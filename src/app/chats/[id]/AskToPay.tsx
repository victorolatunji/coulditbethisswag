"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { DealChat } from "@/lib/chats";
import { createClient } from "@/lib/supabase/client";

const field =
  "mt-1 w-full border border-card-muted/30 bg-card px-2 text-[12px] normal-case text-card-text outline-none placeholder:text-card-muted focus:border-card-accent md:text-[11px]";
const label = "block text-[10px] font-medium uppercase text-card-muted";
const button = "h-8 w-full text-[11px] font-semibold disabled:opacity-60";

// At Sourcing, when CouldItBeThis pays: the shopper tells our team where to
// buy it. After 3 days without us paying, or when we
// can't pay that shop, they can buy it themselves.
export function AskToPay({ chat }: { chat: DealChat }) {
  const router = useRouter();
  const { asked, canBuy, refused, ...sent } = chat.buying!;
  const [open, setOpen] = useState(!asked && refused === null);
  const [where, setWhere] = useState(refused === null ? sent.where : "");
  const [call, setCall] = useState(refused === null ? sent.call : "");
  const [link, setLink] = useState(refused === null ? sent.link : "");
  const [price, setPrice] = useState(sent.price ? Number(sent.price).toFixed(2) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(call: () => PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true);
    setError("");
    const { error } = await call();
    setBusy(false);
    if (error) return setError(error.message);
    setOpen(false);
    router.refresh();
  }

  function ask() {
    const url = link.trim() && !/^https?:\/\//i.test(link.trim()) ? `https://${link.trim()}` : link.trim();
    if (where.trim().length < 2) return setError("Add the store's name.");
    if (!call.trim() && !url) return setError("Add who to call, or a link, so we can pay the store.");
    if (!(Number(price) > 0)) return setError("Add the price.");
    run(() => createClient().rpc("ask_to_pay", { p_deal: chat.id, p_where: where, p_price: Number(price), p_call: call, p_link: url }));
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) ask();
      }}
      className="space-y-2 border-t border-card-muted/15 p-2"
    >
      {open ? (
        <>
          <p className="text-[11px] font-semibold text-card-heading">How do we pay for the item?</p>
          <label className={label}>
            Store
            <input maxLength={120} value={where} onChange={(e) => setWhere(e.target.value)} placeholder="Name and city" className={`${field} h-8`} />
          </label>
          <label className={label}>
            Who to call
            <input maxLength={120} value={call} onChange={(e) => setCall(e.target.value)} placeholder="Name and phone number" className={`${field} h-8`} />
          </label>
          <label className={label}>
            Link
            <input type="url" inputMode="url" autoCapitalize="none" maxLength={490} value={link} onChange={(e) => setLink(e.target.value)} placeholder="The piece on their site" className={`${field} h-8`} />
          </label>
          <p className="text-[10px] text-card-muted">A phone number or a link is enough.</p>
          <label className={label}>
            Price ({chat.quoteCurrency})
            <input type="number" inputMode="decimal" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" className={`${field} h-8`} />
          </label>
          <div className={asked || refused !== null ? "grid grid-cols-2 gap-2" : ""}>
            {(asked || refused !== null) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setWhere(refused === null ? sent.where : "");
                  setCall(refused === null ? sent.call : "");
                  setLink(refused === null ? sent.link : "");
                  setPrice(sent.price ? Number(sent.price).toFixed(2) : "");
                  setError("");
                  setOpen(false);
                }}
                className={`${button} border border-card-accent text-card-heading`}
              >
                Go back
              </button>
            )}
            <button type="submit" disabled={busy} className={`${button} bg-card-accent text-card-accent-text`}>
              {busy ? "One moment…" : asked ? "Save" : "Ask us to pay"}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="text-[11px]">
            {refused !== null ? (
              <>
                <b className="block font-semibold text-card-down">We can&apos;t pay this shop</b>
                {refused} Find another shop, or buy it yourself and we pay you back. Can&apos;t do either? End the deal, with no mark on your record.
              </>
            ) : (
              <>
                <b className="font-semibold">Sent to our team.</b> We&apos;ll tell you when it&apos;s paid.
              </>
            )}
            <span className="block whitespace-pre-line pt-0.5 text-[10px] text-card-muted [overflow-wrap:anywhere]">{[sent.where, sent.call, sent.link].filter(Boolean).join("\n")}</span>
          </p>
          <button type="button" disabled={busy} onClick={() => setOpen(true)} className={`${button} border border-card-accent text-card-heading`}>
            {refused !== null ? "Add another shop" : "Change where to buy it"}
          </button>
          {canBuy && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (window.confirm("Buy it with your own money? We pay you back once it's marked Shipped and our team approves your item and shipping receipts."))
                  run(() => createClient().rpc("buy_it_myself", { p_deal: chat.id }));
              }}
              className={`${button} bg-card-accent text-card-accent-text`}
            >
              I&apos;ll buy it myself
            </button>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-[11px] text-card-down">
          {error}
        </p>
      )}
    </form>
  );
}
