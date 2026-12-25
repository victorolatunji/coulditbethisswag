"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FailedEmail } from "@/lib/admin";
import { LocalTime } from "@/components/ui/LocalTime";
import { createClient } from "@/lib/supabase/client";

const outline = "grid h-8 place-items-center border border-card-accent text-[11px] font-semibold text-card-heading disabled:opacity-60";

// Emails the app couldn't send: open one in your own mail app with the words
// filled in, or let the app try again. Done takes it off the list.
export function FailedEmails({ emails }: { emails: FailedEmail[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function settle(id: string, again: boolean) {
    setBusy(id);
    setError("");
    const { error } = await createClient().rpc("settle_email", { p_id: id, p_again: again });
    setBusy("");
    if (error) return setError(error.message);
    router.refresh();
  }

  return (
    <>
      {error && (
        <p role="alert" className="mt-2 text-[11px] text-down">
          {error}
        </p>
      )}
      <ul className="mt-3 space-y-2">
        {emails.map((e) => (
          <li key={e.id} className="bg-card p-3 text-card-text">
            <b className="block truncate text-[11px]">{e.subject}</b>
            <p className="truncate pt-0.5 text-[11px] text-card-muted">
              To {e.name}, {e.side} · <LocalTime iso={e.at} look="day" />
            </p>
            <p className="pt-0.5 text-[11px] text-card-down">{e.error}</p>
            <div className="mt-2.5 grid grid-cols-3 gap-2">
              {e.email ? (
                <a href={`mailto:${encodeURIComponent(e.email)}?subject=${encodeURIComponent(e.subject)}&body=${encodeURIComponent(e.text)}`} className={outline}>
                  Email them
                </a>
              ) : (
                <span className={`${outline} opacity-60`}>No address</span>
              )}
              <button type="button" disabled={busy === e.id} onClick={() => settle(e.id, true)} className={outline}>
                Try again
              </button>
              <button type="button" disabled={busy === e.id} onClick={() => settle(e.id, false)} className={outline}>
                Done
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
