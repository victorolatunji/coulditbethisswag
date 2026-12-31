"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { refreshBadges } from "@/lib/badges";
import type { ShipReceipt } from "@/lib/admin";
import { cad } from "@/lib/pay-words";
import { offQuote } from "@/lib/receipts";
import { createClient } from "@/lib/supabase/client";
import { tidyMoney } from "@/lib/tidy";

const small = "h-8 text-[11px] font-semibold disabled:opacity-60";
const outline = `${small} border border-card-accent text-card-heading`;
const solid = `${small} bg-card-accent text-card-accent-text`;
const field = "w-full border border-card-muted/30 bg-transparent px-2 text-[12px] text-card-text outline-none focus:border-card-accent md:text-[11px]";
const STATUS = { waiting: "To check", approved: "Approved", again: "Asked for another" };

// What shipping cost the shopper, next to what they quoted
export function ShipCard({ deal, ship, quoted, holds, waits }: { deal: string; ship: ShipReceipt; quoted: number | null; holds: boolean; waits: boolean }) {
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const other = ship.currency !== "CAD";
  const off = quoted !== null && offQuote(ship.paid, ship.currency, quoted, "CAD");

  async function decide(ok: boolean) {
    if (ok && other && !(Number(amount) > 0)) return setError("Add what it comes to in CA$.");
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("decide_ship_receipt", { p_deal: deal, p_ok: ok, p_cad: ok && other ? Number(amount) : null, p_note: ok ? null : note });
    if (!error) await tidyMoney();
    setBusy(false);
    if (error) return setError(error.message);
    setAsk(false);
    refreshBadges();
    router.refresh();
  }

  return (
    <div className={`mt-2 bg-card p-3 text-card-text ${ship.status === "waiting" ? "" : "opacity-70"}`}>
      <div className="flex items-start justify-between gap-3">
        <b className="text-[11px]">Shipping receipt</b>
        <span className={`flex-none px-2 py-0.5 text-[10px] font-bold uppercase ${ship.status === "waiting" ? "bg-card-accent text-card-accent-text" : "border border-card-muted/40 text-card-muted"}`}>{STATUS[ship.status]}</span>
      </div>
      <p className="mt-1.5 text-[11px]">
        Paid {ship.paid.toFixed(2)} {ship.currency}
        {quoted !== null && <span className="text-card-muted"> · quoted {cad(quoted)}</span>}
      </p>
      {ship.sent && (
        <p className="text-[11px]">
          <span className="text-card-muted">{ship.sent.courier} · </span>
          <span className="select-all break-all font-semibold">{ship.sent.tracking}</span>
        </p>
      )}
      {off && (
        <p className="mt-2 border-l-2 border-card-down pl-2.5 text-[11px]">
          <b className="block text-card-down">Look closer: more than 5% off the quote</b>
          {ship.paid > quoted! ? `We pay ${cad(quoted!)} at most, the shopper covers the rest.` : "The client gets the difference back."}
        </p>
      )}
      {ship.url && (
        <a href={ship.url} target="_blank" rel="noopener noreferrer" className="mt-2 block w-fit">
          {ship.pdf ? (
            <span className="grid size-14 place-items-center border border-card-muted/30 text-[11px] font-bold text-card-heading">PDF</span>
          ) : (
            // a private link that expires
            // eslint-disable-next-line @next/next/no-img-element
            <img src={ship.url} alt="Shipping receipt" className="size-14 object-cover" />
          )}
        </a>
      )}
      {waits && <p className="mt-2 text-[11px] font-semibold">The client sees Shipped once you approve this.</p>}
      {holds && <p className="mt-2 text-[11px] text-card-muted">The shopper&apos;s item price waits for this.</p>}
      {ship.note && <p className="mt-2 text-[11px] text-card-muted">Our note: {ship.note}</p>}
      {ship.status === "waiting" &&
        (ask ? (
          <>
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} aria-label="Why" placeholder="What's wrong with it? The shopper sees this." className={`${field} mt-2 py-1.5`} />
            <div className="mt-1 grid grid-cols-2 gap-2">
              <button type="button" disabled={busy} onClick={() => setAsk(false)} className={outline}>
                Go back
              </button>
              <button type="button" disabled={busy} onClick={() => decide(false)} className={solid}>
                {busy ? "One moment…" : "Ask for another"}
              </button>
            </div>
          </>
        ) : (
          <>
            {other && (
              <label className="mt-2 block text-[10px] font-medium uppercase text-card-muted">
                Shipping in CA$
                <input type="number" inputMode="decimal" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" className={`${field} mt-1 h-8`} />
              </label>
            )}
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button type="button" disabled={busy} onClick={() => decide(true)} className={solid}>
                {waits ? "Approve and mark Shipped" : "Approve"}
              </button>
              <button type="button" disabled={busy} onClick={() => setAsk(true)} className={outline}>
                Ask again
              </button>
            </div>
          </>
        ))}
      {error && (
        <p role="alert" className="pt-1.5 text-[11px] text-card-down">
          {error}
        </p>
      )}
    </div>
  );
}
