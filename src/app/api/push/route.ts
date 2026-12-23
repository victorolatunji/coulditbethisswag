import { createClient } from "@supabase/supabase-js";
import { sendNotification } from "web-push";
import { SITE_URL } from "@/lib/site";

// Sends one phone notification. The database calls this with a job's id; the
// words and the phones come from the database (see the phone_alerts
// migration), so a call from anyone else has nothing to send.
type Phone = { endpoint: string; keys: { p256dh: string; auth: string } };
type Job = { side: "client" | "shopper"; title: string; body: string; path: string; tag: string; photo: string | null; badge: number; phones: Phone[] };

export async function POST(request: Request) {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return Response.json({ ok: false }, { status: 503 }); // not set up yet

  const id = ((await request.json().catch(() => null)) as { id?: unknown } | null)?.id;
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ ok: false }, { status: 400 });

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.rpc("take_push", { p_id: id });
  if (error) console.error("push", error.message);
  const job = data as Job | null;
  if (!job) return Response.json({ ok: false }, { status: 404 });

  // This shape is Apple's own: newer iPhones can show it even if our worker
  // (public/sw.js) doesn't run. The worker reads the same thing.
  const message = JSON.stringify({
    web_push: 8030,
    notification: {
      title: job.title,
      body: job.body,
      navigate: `${SITE_URL}${job.path}`,
      tag: job.tag,
      // Android shows the item's picture; iPhones only show our icon and the words
      ...(job.photo && { image: `${SITE_URL}/_next/image?url=${encodeURIComponent(job.photo)}&w=640&q=75` }),
      app_badge: String(job.badge),
      data: { side: job.side },
    },
  });
  const gone: string[] = [];
  await Promise.all(
    job.phones.map((phone) =>
      sendNotification(phone, message, {
        vapidDetails: { subject: "mailto:hello@coulditbethis.com", publicKey, privateKey },
        TTL: 24 * 3600, // phone is off: keep trying for a day
        urgency: "high",
        timeout: 7000,
      }).catch((e: { statusCode?: number; message?: string }) => {
        if (e.statusCode === 404 || e.statusCode === 410) gone.push(phone.endpoint);
        else console.error("push", e.statusCode ?? "", e.message);
      }),
    ),
  );
  if (gone.length) await supabase.rpc("push_gone", { p_id: id, p_endpoints: gone });
  return Response.json({ ok: true });
}
