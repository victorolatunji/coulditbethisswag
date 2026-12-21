"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { DEMO_NOTE, useDemo } from "../../demo";

const CHOICES = [
  { id: "refunded", label: "Full refund" },
  { id: "part_refunded", label: "Part refund" },
  { id: "rejected", label: "No refund" },
] as const;

const box = "h-10 w-full border border-line bg-transparent px-3 text-[16px] text-heading outline-none focus:border-heading md:text-[14px]";

// Decide a report. The database posts the outcome in the deal chat.
export function ReportDecision({ id, currency }: { id: string; currency: string }) {
  const router = useRouter();
  const [pick, setPick] = useState<(typeof CHOICES)[number]["id"] | null>(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const demo = useDemo();

  async function decide() {
    if (!pick) return setError("Pick one.");
    const n = Number(amount);
    if (pick === "part_refunded" && !(n > 0)) return setError("Enter the amount.");
    if (demo) return setError(DEMO_NOTE);
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("resolve_report", {
      p_report: id,
      p_outcome: pick,
      p_amount: pick === "part_refunded" ? n : null,
      p_note: note,
    });
    setBusy(false);
    if (error) return setError(error.message);
    router.refresh();
  }

  return (
    <div className="mt-5 border-t border-line pt-4">
      <h2 className="text-[15px] font-semibold text-heading">Decide</h2>
      <div className="mt-2 grid grid-cols-3 border border-line">
        {CHOICES.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={pick === c.id}
            onClick={() => setPick(c.id)}
            className={`h-10 text-[12.5px] font-semibold ${pick === c.id ? "bg-accent text-accent-text" : "text-heading"}`}
          >
            {c.label}
          </button>
        ))}
      </div>
      {pick === "part_refunded" && (
        <label className="mt-2 block text-[11px] font-medium uppercase text-text">
          Amount ({currency})
          <input type="number" inputMode="decimal" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${box} mt-1`} />
        </label>
      )}
      <label className="mt-2 block text-[11px] font-medium uppercase text-text">
        Note (optional)
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} className={`${box} mt-1 normal-case`} />
      </label>
      {error && (
        <p role="alert" className="pt-2 text-[12px] text-down">
          {error}
        </p>
      )}
      <button type="button" onClick={decide} disabled={busy} className="mt-3 h-11 w-full bg-accent text-[13.5px] font-semibold text-accent-text disabled:opacity-60">
        {busy ? "One moment…" : "Confirm"}
      </button>
    </div>
  );
}
