"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { refreshBadges } from "@/lib/badges";
import { createClient } from "@/lib/supabase/client";

const small = "h-8 text-[11px] font-semibold disabled:opacity-60";
const outline = `${small} border border-card-accent text-card-heading`;
const solid = `${small} bg-card-accent text-card-accent-text`;

// Approve a receipt, or say why when asking for another or giving a strike
export function ReceiptDecision({ id }: { id: string }) {
  const router = useRouter();
  const [ask, setAsk] = useState<"again" | "strike" | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function decide(p_decision: "approved" | "again" | "strike") {
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("decide_receipt", { p_id: id, p_decision, p_note: p_decision === "approved" ? null : note });
    setBusy(false);
    if (error) return setError(error.message);
    refreshBadges();
    router.refresh();
  }

  return (
    <div className="mt-2.5">
      {ask ? (
        <>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
            aria-label="Why"
            placeholder={ask === "again" ? "What's wrong with it? The shopper sees this." : "Why? The shopper sees this and can appeal."}
            className="w-full border border-card-muted/30 bg-transparent px-2 py-1.5 text-[13px] text-card-text outline-none focus:border-card-accent md:text-[12px]"
          />
          <div className="mt-1 grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => setAsk(null)} className={outline}>
              Go back
            </button>
            <button type="button" disabled={busy} onClick={() => decide(ask)} className={solid}>
              {busy ? "One moment…" : ask === "again" ? "Ask for another" : "Give strike"}
            </button>
          </div>
        </>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          <button type="button" disabled={busy} onClick={() => decide("approved")} className={solid}>
            Approve
          </button>
          <button type="button" disabled={busy} onClick={() => setAsk("again")} className={outline}>
            Ask again
          </button>
          <button type="button" disabled={busy} onClick={() => setAsk("strike")} className={outline}>
            Give strike
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="pt-1.5 text-[11px] text-card-down">
          {error}
        </p>
      )}
    </div>
  );
}
