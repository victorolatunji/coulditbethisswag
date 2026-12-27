"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { DealMoney } from "@/lib/admin";
import { createClient } from "@/lib/supabase/client";
import { tidyMoney } from "@/lib/tidy";
import { cad } from "@/lib/pay-words";

type Move = DealMoney["moves"][number];

const WHY: Record<string, string> = { less: "Price difference to client", part: "Part refund to client", by_hand: "Refund made at Stripe" };
const name = (m: Move) =>
  m.kind === "refund" ? (WHY[m.why] ?? "Refund to client") : m.kind === "take_back" ? "Taken back from shopper" : m.why === "item" ? "Item price to shopper" : "Pay to shopper";

// Refunds and pay on this deal: what went out, and what's stuck
export function MoneyCard({ deal, money, needs }: { deal: string; money: DealMoney; needs: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const waiting = money.moves.some((m) => m.status === "waiting");

  async function sendNow() {
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("retry_money", { p_deal: deal });
    if (!error) await tidyMoney();
    setBusy(false);
    if (error) return setError(error.message);
    router.refresh();
  }

  const state = (m: Move) =>
    m.status === "sent" ? "Sent" : m.status === "failed" ? "Bounced: send it another way" : m.kind === "payout" && !money.bank ? "Waiting for bank details" : "Waiting";

  return (
    <div className="mt-2 bg-card p-3 text-card-text">
      <b className="text-[11px]">
        Money {money.test && <span className="font-normal text-card-muted">· test</span>}
      </b>
      {money.disputed && (
        <p className="mt-1.5 border-l-2 border-card-down pl-2.5 text-[11px] text-card-down">
          {money.disputed === "open" ? "The client went to their bank. Answer it at Stripe. Nothing is sent until it's decided." : "The client's bank took the money back. Nothing is sent by itself."}
        </p>
      )}
      {money.moves.length ? (
        <ul className="mt-1.5 divide-y divide-card-muted/15">
          {money.moves.map((m) => (
            <li key={m.id} className="flex items-start justify-between gap-3 py-1.5 text-[11px]">
              <span className="min-w-0">
                {name(m)}
                <small className={`block text-[10px] [overflow-wrap:anywhere] ${m.status === "failed" ? "text-card-down" : "text-card-muted"}`}>
                  {state(m)}
                  {m.status === "waiting" && m.problem && ` · ${m.problem}`}
                </small>
              </span>
              <b className="flex-none">{cad(m.amount)}</b>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-[11px] text-card-muted">Nothing sent yet.</p>
      )}
      {needs && <p className="mt-1.5 border-l-2 border-card-accent pl-2.5 text-[11px]">The rest waits for {needs}.</p>}
      {waiting && !money.disputed && (
        <button type="button" disabled={busy} onClick={sendNow} className="mt-1.5 h-8 w-full border border-card-accent text-[11px] font-semibold text-card-heading disabled:opacity-60">
          {busy ? "One moment…" : "Send now"}
        </button>
      )}
      {error && (
        <p role="alert" className="pt-1.5 text-[11px] text-card-down">
          {error}
        </p>
      )}
    </div>
  );
}
