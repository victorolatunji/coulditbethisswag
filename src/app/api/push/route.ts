import { createClient } from "@supabase/supabase-js";
import { sendNotification } from "web-push";
import { SITE_URL } from "@/lib/site";

// Sends one phone notification. The database calls this with a job's id; the
// words and the phones come from the database (see the phone_alerts
// migration), so a call from anyone else has nothing to send.
type Phone = { endpoint: string; keys: { p256dh: string; auth: string } };
type Job = { side: "client" | "shopper" | "own"; title: string; body: string; path: string; tag: string; photo: string | null; face: string | null; badge: number; phones: Phone[] };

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

  // small copies of our own photos only
  const ours = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/`;
  const small = (url: string | null, w: number) => (url?.startsWith(ours) ? `${SITE_URL}/_next/image?url=${encodeURIComponent(url)}&w=${w}&q=75` : undefined);
  const url = `${SITE_URL}${job.path}`;

  // This shape is Apple's own: newer iPhones show it themselves, without our
  // worker (public/sw.js), and only read the icon's number when it's outside
  // `notification`. Other phones hand the same thing to the worker.
  const message = JSON.stringify({
    web_push: 8030,
    app_badge: String(job.badge),
    notification: {
      title: job.title,
      body: job.body,
      navigate: url,
      tag: job.tag,
      // Android shows the sender's photo and the item; iPhones only our icon and the words
      icon: small(job.face, 256) ?? (job.side === "own" ? `${SITE_URL}/icons/silver-black-192` : undefined),
      image: small(job.photo, 640),
      data: { side: job.side, url },
    },
  });
  const gone: string[] = [];
  const later: string[] = []; // busy or no answer: the database asks again shortly
  await Promise.all(
    job.phones.map((phone) =>
      sendNotification(phone, message, {
        vapidDetails: { subject: "mailto:hello@coulditbethis.com", publicKey, privateKey },
        TTL: 24 * 3600, // phone is off: keep trying for a day
        urgency: "high",
        timeout: 7000,
      }).catch((e: { statusCode?: number; message?: string }) => {
        if (e.statusCode === 404 || e.statusCode === 410) gone.push(phone.endpoint);
        else {
          console.error("push", e.statusCode ?? "", e.message);
          if (!e.statusCode || e.statusCode === 429 || e.statusCode >= 500) later.push(phone.endpoint);
        }
      }),
    ),
  );
  if (gone.length) await supabase.rpc("push_gone", { p_id: id, p_endpoints: gone });
  if (later.length) await supabase.rpc("push_later", { p_id: id, p_endpoints: later });
  return Response.json({ ok: true });
}
