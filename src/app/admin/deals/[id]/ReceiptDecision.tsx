"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { refreshBadges } from "@/lib/badges";
import { createClient } from "@/lib/supabase/client";
import { tidyMoney } from "@/lib/tidy";

const small = "h-8 text-[11px] font-semibold disabled:opacity-60";
const outline = `${small} border border-card-accent text-card-heading`;
const solid = `${small} bg-card-accent text-card-accent-text`;
const field = "w-full border border-card-muted/30 bg-transparent px-2 text-[12px] text-card-text outline-none focus:border-card-accent md:text-[11px]";

const STRIKES = [
  { cancel: true, label: "Cancel and refund", text: "Not sure it's real. The client gets everything back." },
  { cancel: false, label: "Keep the deal", text: "Broke a rule, but the piece is real. A new receipt is needed." },
];

// Approve a receipt, or say why when asking for another or giving a strike.
// `cad`: paid in another currency, so our team types what it comes to.
export function ReceiptDecision({ id, cad, deal }: { id: string; cad: boolean; deal: "open" | "shipped" | "ended" }) {
  const router = useRouter();
  const [ask, setAsk] = useState<"again" | "strike" | null>(null);
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState("");
  const [cancel, setCancel] = useState(true);
  const [fraud, setFraud] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function decide(p_decision: "approved" | "again" | "strike") {
    if (p_decision === "approved" && cad && !(Number(amount) > 0)) return setError("Add what it comes to in CA$.");
    if (p_decision === "strike" && fraud && !window.confirm("Suspend this shopper now?")) return;
    setBusy(true);
    setError("");
    const strike = p_decision === "strike";
    const { error } = await createClient().rpc("decide_receipt", {
      p_id: id,
      p_decision,
      p_note: p_decision === "approved" ? null : note,
      p_cad: p_decision === "approved" && cad ? Number(amount) : null,
      p_cancel: strike && deal === "open" && cancel,
      p_fraud: strike && fraud,
    });
    if (error) {
      setBusy(false);
      return setError(error.message);
    }
    await tidyMoney();
    setBusy(false);
    refreshBadges();
    router.refresh();
  }

  return (
    <div className="mt-2.5">
      {ask ? (
        <>
          {ask === "strike" && deal === "open" && (
            <div className="mb-2 space-y-1.5" role="radiogroup" aria-label="What happens to the deal">
              {STRIKES.map((s) => (
                <label key={s.label} className={`flex cursor-pointer gap-2.5 border px-2.5 py-1.5 text-[11px] ${cancel === s.cancel ? "border-card-accent" : "border-card-muted/25"}`}>
                  <input type="radio" name={`strike-${id}`} checked={cancel === s.cancel} onChange={() => setCancel(s.cancel)} className="mt-0.5 self-start accent-[var(--card-accent)]" />
                  <span>
                    <b className="block font-semibold">{s.label}</b>
                    <span className="text-[10px] text-card-muted">{s.text}</span>
                  </span>
                </label>
              ))}
            </div>
          )}
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
            aria-label="Why"
            placeholder={ask === "again" ? "What's wrong with it? The shopper sees this." : "Why? The shopper sees this and can appeal."}
            className={`${field} py-1.5`}
          />
          {ask === "strike" && (
            <label className="mt-1 flex cursor-pointer items-center gap-2 text-[11px]">
              <input type="checkbox" checked={fraud} onChange={(e) => setFraud(e.target.checked)} className="size-3.5 flex-none accent-[var(--card-accent)]" />
              Clearly fake: suspend them now
            </label>
          )}
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => setAsk(null)} className={outline}>
              Go back
            </button>
            <button type="button" disabled={busy} onClick={() => decide(ask)} className={solid}>
              {busy ? "One moment…" : ask === "again" ? "Ask for another" : deal === "open" && cancel ? "Strike and refund" : "Give strike"}
            </button>
          </div>
        </>
      ) : (
        <>
          {cad && (
            <label className="mb-2 block text-[10px] font-medium uppercase text-card-muted">
              Item price in CA$
              <input type="number" inputMode="decimal" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" className={`${field} mt-1 h-8`} />
            </label>
          )}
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
          <p className="pt-1.5 text-[10px] text-card-muted">Blurry or a page missing? Ask again, no strike.</p>
        </>
      )}
      {error && (
        <p role="alert" className="pt-1.5 text-[11px] text-card-down">
          {error}
        </p>
      )}
    </div>
  );
}
