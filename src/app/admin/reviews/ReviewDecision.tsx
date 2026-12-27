"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { tidyMoney } from "@/lib/tidy";

// Cancel with a refund, or the deal carries on. Posted in the deal chat.
export function ReviewDecision({ dealId }: { dealId: string }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [theirs, setTheirs] = useState(false); // the client changed their mind
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function decide(cancel: boolean) {
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("resolve_escalation", { p_deal: dealId, p_cancel: cancel, p_note: note, p_changed_mind: cancel && theirs });
    setBusy(false);
    if (error) return setError(error.message);
    await tidyMoney();
    router.refresh();
  }

  return (
    <div className="mt-3 border-t border-card-muted/15 pt-3">
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={300}
        placeholder="Note for both (optional)"
        className="h-9 w-full border border-card-muted/30 bg-transparent px-3 text-[12px] text-card-text outline-none placeholder:text-card-muted focus:border-card-accent md:text-[11px]"
      />
      <label className="mt-2 flex cursor-pointer items-center gap-2 text-[11px]">
        <input type="checkbox" checked={theirs} onChange={(e) => setTheirs(e.target.checked)} className="size-3.5 flex-none accent-[var(--card-accent)]" />
        Client changed their mind: card fee comes off the refund
      </label>
      {error && (
        <p role="alert" className="pt-2 text-[11px] text-card-down">
          {error}
        </p>
      )}
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" disabled={busy} onClick={() => decide(true)} className="h-9 bg-card-accent text-[11px] font-semibold text-card-accent-text disabled:opacity-60">
          Cancel + refund
        </button>
        <button type="button" disabled={busy} onClick={() => decide(false)} className="h-9 border border-card-accent text-[11px] font-semibold text-card-heading disabled:opacity-60">
          Carry on
        </button>
      </div>
    </div>
  );
}
