"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { tidyMoney } from "@/lib/tidy";

const CHOICES = [
  { id: "refunded", label: "Full refund" },
  { id: "part_refunded", label: "Part refund" },
  { id: "rejected", label: "No refund" },
] as const;

const box = "h-9 w-full border border-line bg-transparent px-3 text-[12px] text-heading outline-none focus:border-heading md:text-[12px]";

// Decide a report. The database posts the outcome in the deal chat.
export function ReportDecision({ id, currency, kind }: { id: string; currency: string; kind: string }) {
  const router = useRouter();
  const [pick, setPick] = useState<(typeof CHOICES)[number]["id"] | null>(null);
  const [shopper, setShopper] = useState(kind !== "lost"); // who covers the refund
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function decide() {
    if (!pick) return setError("Pick one.");
    const n = Number(amount);
    if (pick === "part_refunded" && !(n > 0)) return setError("Enter the amount.");
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("resolve_report", {
      p_report: id,
      p_outcome: pick,
      p_amount: pick === "part_refunded" ? n : null,
      p_note: note,
      p_shopper_covers: shopper,
    });
    setBusy(false);
    if (error) return setError(error.message);
    await tidyMoney();
    router.refresh();
  }

  return (
    <div className="mt-5 border-t border-line pt-4">
      <h2 className="text-[13px] font-semibold text-heading">Decide</h2>
      <div className="mt-2 grid grid-cols-3 border border-line">
        {CHOICES.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={pick === c.id}
            onClick={() => setPick(c.id)}
            className={`h-9 text-[11px] font-semibold ${pick === c.id ? "bg-accent text-accent-text" : "text-heading"}`}
          >
            {c.label}
          </button>
        ))}
      </div>
      {pick && pick !== "rejected" && (
        <>
          <p className="mt-2 text-[10px] font-medium uppercase text-text">Who covers it?</p>
          <div className="mt-1 grid grid-cols-2 border border-line">
            {[true, false].map((s) => (
              <button key={String(s)} type="button" aria-pressed={shopper === s} onClick={() => setShopper(s)} className={`h-8 text-[11px] font-semibold ${shopper === s ? "bg-accent text-accent-text" : "text-heading"}`}>
                {s ? "Shopper" : "Us"}
              </button>
            ))}
          </div>
          <p className="pt-1 text-[10px] text-text">{shopper ? "It comes off what the shopper gets." : "The shopper still gets back what they spent."}</p>
        </>
      )}
      {pick === "part_refunded" && (
        <label className="mt-2 block text-[10px] font-medium uppercase text-text">
          Amount ({currency})
          <input type="number" inputMode="decimal" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${box} mt-1`} />
        </label>
      )}
      <label className="mt-2 block text-[10px] font-medium uppercase text-text">
        Note (optional)
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} className={`${box} mt-1 normal-case`} />
      </label>
      {error && (
        <p role="alert" className="pt-2 text-[11px] text-down">
          {error}
        </p>
      )}
      <button type="button" onClick={decide} disabled={busy} className="mt-3 h-9 w-full bg-accent text-[11px] font-semibold text-accent-text disabled:opacity-60">
        {busy ? "One moment…" : "Confirm"}
      </button>
    </div>
  );
}
