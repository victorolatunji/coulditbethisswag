import { createClient } from "@supabase/supabase-js";
import { writeEmail, type EmailJob } from "@/lib/emails";

// Sends one email. The database calls this with a job's id; who it's for and
// what it's about come from the database (see the deal_timers_emails
// migration), so a call from anyone else has nothing to send.
export async function POST(request: Request) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return Response.json({ ok: false }, { status: 503 }); // not set up yet: the database tries again, then tells the admin

  const id = ((await request.json().catch(() => null)) as { id?: unknown } | null)?.id;
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ ok: false }, { status: 400 });

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.rpc("take_email", { p_id: id });
  if (error) console.error("email", error.message);
  const job = data as (EmailJob & { to: string }) | null;
  if (!job) return Response.json({ ok: false }, { status: 404 });

  let ok = false;
  let problem = "";
  let final = false; // trying again won't help
  try {
    const { subject, text, html } = writeEmail(job);
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      // the key makes Resend send this one once, even if we ask twice
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `app-email/${id}` },
      body: JSON.stringify({
        from: "CouldItBeThis <shoppers@coulditbethis.com>",
        to: [job.to],
        reply_to: "shoppers@coulditbethis.com",
        subject,
        text,
        html,
      }),
      signal: AbortSignal.timeout(8000),
    });
    const name = res.ok ? "" : (((await res.json().catch(() => null)) as { name?: string } | null)?.name ?? "");
    ok = res.ok || name === "invalid_idempotent_request"; // that one means it already went
    if (!ok) {
      const quota = name.endsWith("quota_exceeded");
      problem = quota ? "Resend's email limit is reached" : `Resend said no: ${name || res.status}`;
      final = quota || (res.status < 500 && res.status !== 429 && res.status !== 409);
    }
  } catch (e) {
    problem = "Resend didn't answer";
    console.error("email", (e as Error).name);
  }
  if (problem) console.error("email", problem);
  await supabase.rpc("email_result", { p_id: id, p_ok: ok, p_error: problem || null, p_final: final });
  return Response.json({ ok });
}
