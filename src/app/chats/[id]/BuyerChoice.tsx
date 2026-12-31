"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { DealChat } from "@/lib/chats";
import { createClient } from "@/lib/supabase/client";

const QUESTION = "How should we pay for this piece?";
const CHOICES = [
  { id: "shopper", label: "I'll buy it, pay me back", text: "You pay the store and shipping. We pay you back, up to your quote." },
  { id: "company", label: "CouldItBeThis pays the store", text: "You tell us where to buy it. We pay the store and send you a shipping label. Your share of the fee is 70% instead of 80%." },
] as const;

// The shopper's first step after Accept: who pays, once for the whole deal.
// The client never sees it. `onStart`: the same tap moves the deal to
// Sourcing (not given while a luxury payment is still being confirmed).
export function BuyerChoice({ chat, onStart }: { chat: DealChat; onStart?: () => Promise<void> }) {
  const router = useRouter();
  const [pick, setPick] = useState<(typeof CHOICES)[number]["id"] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (!pick) return;
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("pick_buyer", { p_deal: chat.id, p_buyer: pick });
    if (error) {
      setBusy(false);
      return setError(error.message);
    }
    // if starting fails, the choice is kept and Mark as Sourcing is there to try again
    await onStart?.();
    setBusy(false);
    router.refresh();
  }

  return (
    <fieldset className="border-t border-card-muted/15 px-3 py-2">
      <legend className="sr-only">{QUESTION}</legend>
      <p aria-hidden="true" className="text-[11px] font-semibold text-card-heading">
        {QUESTION}
      </p>
      <div className="mt-1.5 space-y-1.5">
        {CHOICES.map((c) => (
          <label key={c.id} className={`flex cursor-pointer gap-2.5 border px-3 py-2 text-[11px] ${pick === c.id ? "border-card-accent" : "border-card-muted/25"}`}>
            <input type="radio" name="buyer" value={c.id} checked={pick === c.id} onChange={() => setPick(c.id)} className="mt-0.5 self-start accent-[var(--card-accent)]" />
            <span>
              <b className="block font-semibold">{c.label}</b>
              <span className="text-[10px] text-card-muted">{c.text}</span>
            </span>
          </label>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-1.5 text-[11px] text-card-down">
          {error}
        </p>
      )}
      <button type="button" disabled={!pick || busy} onClick={save} className="mt-2 h-8 w-full bg-card-accent text-[11px] font-semibold text-card-accent-text disabled:opacity-60">
        {busy ? "One moment…" : onStart ? "Start sourcing" : "Confirm"}
      </button>
      <p className="mt-1 text-center text-[10px] text-card-muted">You can&apos;t change who pays later.</p>
    </fieldset>
  );
}
