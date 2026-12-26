"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { refreshBadges } from "@/lib/badges";
import { createClient } from "@/lib/supabase/client";

// A request for something we can't source: tell our team, once. The client isn't told who did.
export function NotAllowed({ id, told }: { id: string; told: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function send() {
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("flag_request", { p_request: id, p_note: note });
    setBusy(false);
    if (error) return setError("Couldn't send. Try again.");
    setSent(true);
    refreshBadges();
    router.refresh();
  }

  if (sent || told) return <p role="status" className="mt-4 text-[11px] text-text">Thanks, you told our team.</p>;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-3 py-1 text-[11px] text-text underline underline-offset-2">
        Not allowed?
      </button>
    );
  }
  return (
    <div className="mt-4 border border-line p-3">
      <p className="text-[11px] font-semibold text-heading">Something we shouldn&apos;t source? Tell our team.</p>
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={300}
        aria-label="What's wrong with it"
        placeholder="What's wrong with it? (optional)"
        className="mt-2 h-8 w-full border border-line bg-transparent px-2.5 text-[12px] text-heading outline-none placeholder:text-text/60 focus:border-heading md:text-[11px]"
      />
      {error && (
        <p role="alert" className="pt-1.5 text-[11px] text-down">
          {error}
        </p>
      )}
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={send} disabled={busy} className="h-7 bg-accent px-3 text-[11px] font-semibold text-accent-text disabled:opacity-60">
          {busy ? "Sending…" : "Tell our team"}
        </button>
        <button type="button" onClick={() => setOpen(false)} disabled={busy} className="h-7 border border-line px-3 text-[11px] font-semibold text-heading">
          Cancel
        </button>
      </div>
    </div>
  );
}
