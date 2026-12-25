"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { refreshBadges } from "@/lib/badges";
import { createClient } from "@/lib/supabase/client";
import { useOnLeave } from "@/lib/use-on-leave";

// An open request in the shopper's lists, with a small x to clear it. It asks
// first, and only this shopper stops seeing it: the client isn't told.
// `toMe`: sent only to them, so they turn it down instead and the client is told.
export function ClearableRequest({ id, title, toMe, children }: { id: string; title: string; toMe: boolean; children: React.ReactNode }) {
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);
  const [error, setError] = useState("");
  useOnLeave(() => setAsk(false));

  async function clear() {
    setBusy(true);
    setError("");
    const supabase = createClient();
    const { error } = toMe ? await supabase.rpc("turn_down_request", { p_request: id }) : await supabase.from("cleared_requests").insert({ request_id: id });
    setBusy(false);
    // 23505: already cleared, on another phone say
    if (error && error.code !== "23505") return setError(toMe ? "Couldn't turn it down. Try again." : "Couldn't clear it. Try again.");
    setGone(true);
    refreshBadges();
    router.refresh();
  }

  if (gone) return null;
  if (ask) {
    return (
      <li className="bg-card p-3.5 text-card-text">
        <b className="block truncate text-[12px] leading-tight">{title}</b>
        <p className="pt-1 text-[11px] text-card-muted">{toMe ? "Turn this request down? We'll tell the client." : "Clear this request? You won't see it again."}</p>
        <div className="flex items-center gap-2 pt-2.5">
          <button type="button" onClick={clear} disabled={busy} className="bg-card-accent px-3 py-1.5 text-[11px] font-semibold text-card-accent-text disabled:opacity-60">
            {toMe ? (busy ? "Turning down…" : "Turn down") : busy ? "Clearing…" : "Clear"}
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => {
              setError("");
              setAsk(false);
            }}
            disabled={busy}
            className="border border-card-accent px-3 py-1.5 text-[11px] font-semibold text-card-heading disabled:opacity-60"
          >
            Keep
          </button>
        </div>
        {error && (
          <p role="alert" className="pt-2 text-[11px] text-card-text">
            {error}
          </p>
        )}
      </li>
    );
  }
  return (
    <li className="relative">
      {children}
      {toMe ? (
        <button type="button" onClick={() => setAsk(true)} className="absolute bottom-3.5 right-3.5 py-1.5 text-[11px] text-card-muted underline underline-offset-2">
          Can&apos;t do this one
        </button>
      ) : (
        <button type="button" onClick={() => setAsk(true)} aria-label={`Clear request: ${title}`} className="absolute right-0 top-0 grid size-10 place-items-center text-card-muted">
          <svg aria-hidden="true" viewBox="0 0 12 12" className="size-2.5" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M1 1l10 10M11 1L1 11" />
          </svg>
        </button>
      )}
    </li>
  );
}
