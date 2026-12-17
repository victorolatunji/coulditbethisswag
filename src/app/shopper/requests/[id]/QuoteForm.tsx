"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { timeLeft } from "@/lib/chats";
import type { Quote } from "@/lib/requests";
import { CURRENCIES } from "@/lib/sample-data";
import { createClient } from "@/lib/supabase/client";

const input = "h-10 w-full border border-line bg-surface px-3 text-[14px] text-heading outline-none focus:border-heading";
const label = "text-[11px] font-medium uppercase text-text";
const outline = "h-10 border border-heading px-4 text-[13px] font-semibold text-heading disabled:opacity-60";
const solid = "h-10 bg-accent px-4 text-[13px] font-semibold text-accent-text disabled:opacity-60";

const DONE: Record<string, string> = {
  accepted: "The client accepted this quote. You'll find the deal chat under Deals.",
  declined: "This quote was declined. The client chose another quote or cancelled the request.",
  withdrawn: "You withdrew this quote.",
};

// Send, edit, withdraw or renew your quote. Every send needs the rules ticked.
export function QuoteForm({
  requestId,
  requestOpen,
  defaultCurrency,
  quote,
}: {
  requestId: string;
  requestOpen: boolean;
  defaultCurrency: string;
  quote: Quote | null;
}) {
  const router = useRouter();
  const [item, setItem] = useState(quote ? String(quote.itemPrice) : "");
  const [fee, setFee] = useState(quote ? String(quote.fee) : "");
  const [shipping, setShipping] = useState(quote ? String(quote.shipping) : "");
  const [currency, setCurrency] = useState(quote?.currency ?? defaultCurrency);
  const [note, setNote] = useState(quote?.note ?? "");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  const status = quote?.status;
  if (status && DONE[status]) {
    return <p className="mt-5 bg-card p-4 text-[13px] text-card-text">{DONE[status]}</p>;
  }
  if (!requestOpen) {
    return <p className="mt-5 bg-card p-4 text-[13px] text-card-text">This request is no longer taking quotes.</p>;
  }

  const n = (v: string) => (v.trim() === "" ? NaN : Number(v));
  const total = [item, fee, shipping].map(n).reduce((a, b) => a + (isNaN(b) ? 0 : b), 0);

  async function save() {
    const prices = [n(item), n(fee), n(shipping)];
    if (prices.some((p) => isNaN(p) || p < 0)) return setError("Fill in the item price, your fee and shipping (0 is fine).");
    if (!agreed) return setError("Tick the box to agree to the shopper rules.");
    setBusy(true);
    setError("");
    setSaved("");
    const fields = { item_price: prices[0], shopper_fee: prices[1], shipping: prices[2], currency, note: note.trim() || null };
    const supabase = createClient();
    const { error } = quote
      ? await supabase.from("quotes").update({ ...fields, status: "pending" }).eq("id", quote.id)
      : await supabase.from("quotes").insert({ ...fields, request_id: requestId });
    setBusy(false);
    if (error) return setError(error.message || "Couldn't send. Try again.");
    setSaved(quote ? (status === "expired" ? "Quote renewed. It's open for another 48 hours." : "Quote updated.") : "Quote sent. The client has 48 hours to accept it.");
    setAgreed(false);
    router.refresh();
  }

  async function withdraw() {
    if (!quote) return;
    setBusy(true);
    setError("");
    const { error } = await createClient().from("quotes").update({ status: "withdrawn" }).eq("id", quote.id);
    setBusy(false);
    if (error) return setError("Couldn't withdraw. Try again.");
    router.refresh();
  }

  const title = !quote ? "Send a quote" : status === "expired" ? "Renew your quote" : "Your quote";

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="mt-5 border-t border-line pt-4"
    >
      <h2 className="text-[15px] font-semibold text-heading">{title}</h2>
      {status === "pending" && quote && (
        <p suppressHydrationWarning className="pt-0.5 text-[12px] text-text">
          Waiting for the client. Open for {timeLeft(quote.expiresAt, 0)}. Changing the price restarts the 48 hours.
        </p>
      )}
      {status === "expired" && <p className="pt-0.5 text-[12px] text-text">This quote expired after 48 hours. Check your prices and send it again.</p>}

      <div className="mt-3 grid grid-cols-3 gap-2">
        {(
          [
            ["Item price", item, setItem],
            ["Your fee", fee, setFee],
            ["Shipping", shipping, setShipping],
          ] as const
        ).map(([l, v, set]) => (
          <div key={l}>
            <label className={label}>
              {l}
              <input type="number" inputMode="decimal" min={0} step="0.01" value={v} onChange={(e) => set(e.target.value)} className={`${input} mt-1`} />
            </label>
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-end gap-2">
        <label className={`${label} w-28`}>
          Currency
          <select value={currency} onChange={(e) => setCurrency(e.target.value)} className={`${input} mt-1`}>
            {CURRENCIES.map((c) => (
              <option key={c.code}>{c.code}</option>
            ))}
          </select>
        </label>
        <p className="flex-1 pb-2.5 text-right text-[14px] text-heading">
          Client pays <b>{total.toFixed(2)} {currency}</b>
        </p>
      </div>
      <label className={`${label} mt-2 block`}>
        Note to the client (optional)
        <textarea
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={1000}
          placeholder="Where you'll buy it, how long it takes..."
          className="mt-1 w-full border border-line bg-surface px-3 py-2 text-[14px] normal-case text-heading outline-none focus:border-heading"
        />
      </label>

      <div className="mt-3 bg-card p-3.5 text-card-text">
        <p className="text-[12px] font-semibold text-card-heading">Shopper rules</p>
        <ul className="mt-1 space-y-1 text-[12px]">
          <li>· &ldquo;Can&apos;t get it&rdquo; counts on your record.</li>
          <li>· No cancelling after Shipped.</li>
          <li>· Your quote is open for 48 hours. If the client picks another quote, yours is declined.</li>
        </ul>
        <label className="mt-2.5 flex items-start gap-2 text-[12.5px]">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 size-4 accent-[#0A1F5C]" />
          I&apos;ve read the rules and agree.
        </label>
      </div>

      {error && (
        <p role="alert" className="pt-2 text-[12px] text-down">
          {error}
        </p>
      )}
      {saved && (
        <p role="status" className="pt-2 text-[12px] font-semibold text-heading">
          {saved}
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <button type="submit" disabled={busy} className={`${solid} flex-1`}>
          {busy ? "One moment…" : !quote ? "Send quote" : status === "expired" ? "Renew quote" : "Update quote"}
        </button>
        {status === "pending" && (
          <button type="button" onClick={withdraw} disabled={busy} className={outline}>
            Withdraw
          </button>
        )}
      </div>
    </form>
  );
}
