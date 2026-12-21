"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { DEMO_NOTE, useDemo } from "../demo";

// Cancel with a refund, or the deal carries on. Posted in the deal chat.
export function ReviewDecision({ dealId }: { dealId: string }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const demo = useDemo();

  async function decide(cancel: boolean) {
    if (demo) return setError(DEMO_NOTE);
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("resolve_escalation", { p_deal: dealId, p_cancel: cancel, p_note: note });
    setBusy(false);
    if (error) return setError(error.message);
    router.refresh();
  }

  return (
    <div className="mt-3 border-t border-card-muted/15 pt-3">
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={300}
        placeholder="Note for both (optional)"
        className="h-10 w-full border border-card-muted/30 bg-transparent px-3 text-[16px] text-card-text outline-none placeholder:text-card-muted focus:border-card-accent md:text-[13px]"
      />
      {error && (
        <p role="alert" className="pt-2 text-[12px] text-card-down">
          {error}
        </p>
      )}
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" disabled={busy} onClick={() => decide(true)} className="h-10 bg-card-accent text-[12.5px] font-semibold text-card-accent-text disabled:opacity-60">
          Cancel + refund
        </button>
        <button type="button" disabled={busy} onClick={() => decide(false)} className="h-10 border border-card-accent text-[12.5px] font-semibold text-card-heading disabled:opacity-60">
          Carry on
        </button>
      </div>
    </div>
  );
}
