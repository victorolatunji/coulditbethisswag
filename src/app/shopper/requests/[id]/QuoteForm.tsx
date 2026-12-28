"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { timeLeft } from "@/lib/chats";
import { PARCELS, type Parcel, type SizePrice, type Speed } from "@/lib/ship-prices";
import type { Quote } from "@/lib/requests";
import { CURRENCIES } from "@/lib/catalog";
import { createClient } from "@/lib/supabase/client";
import { useOnLeave } from "@/lib/use-on-leave";
import { RulesBox, SHOPPER_RULES } from "@/components/ui/RulesBox";

// same boxes as the rest of the app: clear, with a thin line and white text
const input =
  "h-8 w-full border border-line bg-transparent px-2.5 text-[12px] text-heading outline-none placeholder:text-text/60 focus:border-heading md:text-[11px]";
const label = "text-[10px] font-medium uppercase text-text";
const outline = "h-8 border border-heading px-3 text-[11px] font-semibold text-heading disabled:opacity-60";
const solid = "h-8 bg-accent px-3 text-[11px] font-semibold text-accent-text disabled:opacity-60";

const DONE: Record<string, string> = {
  accepted: "This quote has been accepted.",
  declined: "The client chose another quote.",
  closed: "This request is closed for quotes.",
};

// The quote or request changed while this page was open (first come, first
// served): say what happened instead of a vague error.
function Done({ status, quote }: { status: string; quote?: Quote | null }) {
  const money = (n: number) => `${quote?.currency ?? ""} ${n.toFixed(2)}`.trim();
  return (
    <>
    {/* the quote as it was sent, for accepted and declined quotes */}
    {quote && (status === "accepted" || status === "declined") && (
      <dl className="mt-4 grid grid-cols-2 gap-px bg-line text-[11px]">
        {[
          ["Item", money(quote.itemPrice)],
          ["Your fee", money(quote.fee)],
          ["Shipping", money(quote.shipping)],
          ["Total", quote.totalLabel],
        ].map(([k, v]) => (
          <div key={k} className="bg-bg px-3 py-2">
            <dt className="text-[10px] uppercase text-text">{k}</dt>
            <dd className="font-semibold text-heading">{v}</dd>
          </div>
        ))}
        {quote.note && (
          <div className="col-span-2 bg-bg px-3 py-2">
            <dt className="text-[10px] uppercase text-text">Your note</dt>
            <dd className="whitespace-pre-line text-heading">{quote.note}</dd>
          </div>
        )}
      </dl>
    )}
    <div className="mt-4 flex items-center justify-between gap-3 border border-line px-3 py-2">
      <p className="text-[11px] text-heading">{DONE[status]}</p>
      {status === "accepted" && (
        <Link href="/shopper/deals" className="flex-none bg-accent px-3 py-1.5 text-[11px] font-semibold text-accent-text">
          Go to deals
        </Link>
      )}
    </div>
    </>
  );
}

// Send, edit, withdraw or renew your quote. Every send needs the rules ticked.
export function QuoteForm({
  requestId,
  requestOpen,
  defaultCurrency,
  cadOnly,
  sizes,
  speed,
  budget,
  quote,
}: {
  requestId: string;
  requestOpen: boolean;
  defaultCurrency: string;
  cadOnly: boolean; // clients pay in Canadian dollars, so quotes are too
  sizes: SizePrice[]; // our shipping estimate for each parcel size, and whether the piece fits
  speed: Speed; // what the client picked
  budget: number | null; // the most the client wants to pay, in defaultCurrency
  quote: Quote | null;
}) {
  const router = useRouter();
  // the prices already sent, unless they were in another currency
  const old = cadOnly && quote?.currency !== "CAD" ? null : quote;
  const [item, setItem] = useState(old ? old.itemPrice.toFixed(2) : "");
  const [fee, setFee] = useState(old ? old.fee.toFixed(2) : "");
  const [shipping, setShipping] = useState(old ? old.shipping.toFixed(2) : "");
  const [picked, setParcel] = useState<Parcel | null>(old?.parcel ?? null);
  const [currency, setCurrency] = useState(old?.currency ?? defaultCurrency);
  const [note, setNote] = useState(quote?.note ?? "");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [gone, setGone] = useState<string | null>(null); // found out on save
  // the fee limit for each currency, from the same table the database checks
  const [rules, setRules] = useState<Record<string, { share: number; min: number }>>({});
  useEffect(() => {
    let here = true;
    createClient()
      .from("fee_rules")
      .select("currency, max_share, min_fee")
      .then(({ data }) => {
        if (!here || !data) return;
        setRules(Object.fromEntries(data.map((r) => [r.currency as string, { share: Number(r.max_share), min: Number(r.min_fee) }])));
      });
    return () => {
      here = false;
    };
  }, []);
  useOnLeave(() => {
    setBusy(false);
    setConfirm(false);
  });

  const status = quote?.status;
  if (gone) return <Done status={gone} quote={quote} />;
  if (status && DONE[status]) return <Done status={status} quote={quote} />;
  if (!requestOpen) return <Done status="closed" />;

  // a save failed: was it because the client got there first?
  async function checkGone() {
    const supabase = createClient();
    if (quote) {
      const { data } = await supabase.from("quotes").select("status").eq("id", quote.id).maybeSingle();
      if (data && DONE[data.status as string]) {
        setGone(data.status as string);
        router.refresh();
        return true;
      }
    }
    const { data: r } = await supabase.from("requests").select("status").eq("id", requestId).maybeSingle();
    if (r && !["open", "quoted"].includes(r.status as string)) {
      setGone("closed");
      router.refresh();
      return true;
    }
    return false;
  }

  // We estimate shipping from the parcel's size. An open quote keeps the
  // estimate it was sent with, until its size changes.
  const kept = old?.status === "pending" && old.parcel && old.shipEstimate !== null ? { parcel: old.parcel, price: old.shipEstimate, fits: true } : null;
  const sizeOf = (p: Parcel | null) => (!cadOnly ? null : kept && p === kept.parcel ? kept : (sizes.find((s) => s.parcel === p && s.fits) ?? null));
  const size = sizeOf(picked);
  const parcel = size?.parcel ?? null;
  // a new size brings its own estimate, unless they typed their own price
  function pick(p: Parcel) {
    const next = sizeOf(p);
    if (next && (shipping.trim() === "" || !size || Number(shipping) === size.price)) setShipping(next.price.toFixed(2));
    setParcel(p);
    setError("");
  }

  const n = (v: string) => (v.trim() === "" ? NaN : Number(v));
  const total = [item, fee, shipping].map(n).reduce((a, b) => a + (isNaN(b) ? 0 : b), 0);
  // the most you can charge: a share of the item price, or the small minimum
  const rule = rules[currency];
  const maxFee = rule ? Math.round(Math.max((isNaN(n(item)) ? 0 : n(item)) * rule.share, rule.min) * 100) / 100 : null;
  // only a heads up, and only in the client's own currency
  const overBudget = budget !== null && currency === defaultCurrency && n(item) > budget;
  const lowShipping = !!size && n(shipping) < size.price;
  const overFee = maxFee !== null && !isNaN(n(fee)) && n(fee) > maxFee;

  async function save() {
    const prices = [n(item), n(fee), n(shipping)];
    if (cadOnly && !sizes.length) return setError("Add your city and country in your profile first.");
    if (cadOnly && !parcel) return setError("Pick the size of the packed box.");
    if (prices.some((p) => isNaN(p) || p < 0)) return setError(cadOnly ? "Fill in the item price, your fee and shipping." : "Fill in the item price, your fee and shipping (0 is fine).");
    if (!(prices[0] > 0) || prices[0] >= 1_000_000) return setError("Add the item price.");
    if (overFee) return setError(`Your fee can be up to ${maxFee!.toFixed(2)} ${currency} on this item.`);
    if (!agreed) return setError("Tick the box to agree to the shopper rules.");
    setBusy(true);
    setError("");
    const fields = { item_price: prices[0], shopper_fee: prices[1], shipping: prices[2], currency, note: note.trim() || null, ...(cadOnly ? { parcel } : {}) };
    const supabase = createClient();
    const { error } = quote
      ? await supabase.from("quotes").update({ ...fields, status: "pending" }).eq("id", quote.id)
      : await supabase.from("quotes").insert({ ...fields, request_id: requestId });
    if (error) {
      setBusy(false);
      if (await checkGone()) return;
      return setError(error.message || "Couldn't send. Try again.");
    }
    // done: close the form and go to the list of active quotes
    const done = !quote || status === "withdrawn" ? "sent" : status === "expired" ? "renewed" : "updated";
    router.push(`/shopper/quotes?done=${done}`);
    router.refresh();
  }

  async function withdraw() {
    if (!quote) return;
    setBusy(true);
    setError("");
    const { error } = await createClient().from("quotes").update({ status: "withdrawn" }).eq("id", quote.id);
    if (error) {
      setBusy(false);
      if (await checkGone()) return;
      return setError("Couldn't withdraw. Try again.");
    }
    router.push("/shopper/quotes?done=withdrawn");
    router.refresh();
  }

  // one price to type in
  const box = (name: string, value: string, set: (v: string) => void, bad = false) => (
    <label className={`${label} min-w-0`}>
      {name}
      <input
        type="number"
        inputMode="decimal"
        min={0}
        step="0.01"
        placeholder="0.00"
        value={value}
        onChange={(e) => set(e.target.value)}
        // tidy to two decimals once you're done typing: 450 → 450.00
        onBlur={() => {
          const x = Number(value);
          if (value.trim() !== "" && !isNaN(x) && x >= 0) set(x.toFixed(2));
        }}
        aria-invalid={bad}
        className={`${input} mt-1 ${bad ? "border-down" : ""}`}
      />
    </label>
  );

  const fresh = !quote || status === "withdrawn"; // a withdrawn quote can be sent again
  const title = fresh ? "Send a quote" : status === "expired" ? "Renew your quote" : "Your quote";

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="mt-4 border-t border-line pt-3"
    >
      <h2 className="text-[12px] font-semibold text-heading">{title}</h2>
      {status === "pending" && quote && (
        <p suppressHydrationWarning className="pt-0.5 text-[11px] text-text">
          Open for {timeLeft(quote.expiresAt, 0)}.
        </p>
      )}
      {status === "expired" && <p className="pt-0.5 text-[11px] text-text">Expired. Check your prices and send again.</p>}

      <div className={`mt-2.5 grid gap-2 ${cadOnly ? "grid-cols-2" : "grid-cols-3"}`}>
        {box("Item price", item, setItem)}
        {box("Your fee", fee, setFee, overFee)}
        {!cadOnly && box("Shipping", shipping, setShipping)}
      </div>
      <p className="pt-1.5 text-[11px] text-text">Check the item price before you quote. Paying more lowers your fee. Paying less refunds the client the difference.</p>
      {overBudget && <p className="pt-1 text-[10px] font-semibold text-heading">Above the client&apos;s budget.</p>}
      {maxFee !== null && (
        <p className={`pt-1 text-[10px] ${overFee ? "text-down" : "text-text"}`}>
          Your fee: up to {maxFee.toFixed(2)} {currency} ({Math.round(rule!.share * 100)}% of the item price, or {rule!.min} {currency} on cheaper pieces).
        </p>
      )}
      {cadOnly && (
        <fieldset className="mt-3 border border-line px-2.5 pb-2.5">
          <legend className={`${label} px-1`}>Shipping</legend>
          <p className="text-[11px] text-text">
            Pick the size of the packed box.{speed === "express" && <b className="font-semibold text-heading"> Your client wants Express shipping.</b>}
          </p>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {PARCELS.map((p) => {
              // too small for this piece: can't be picked
              const small = sizes.some((x) => x.parcel === p.id && !x.fits) && kept?.parcel !== p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={small}
                  aria-pressed={parcel === p.id}
                  onClick={() => pick(p.id)}
                  className={`min-w-0 border px-1.5 py-1 text-[11px] font-semibold disabled:opacity-50 ${parcel === p.id ? "border-accent bg-accent text-accent-text" : "border-line text-heading"}`}
                >
                  {p.label}
                  <span className="block text-[10px] font-normal">{small ? "Too small" : p.text}</span>
                </button>
              );
            })}
          </div>
          <div className="mt-2.5 grid grid-cols-3 items-end gap-2">
            {box("Shipping price", shipping, setShipping)}
            <p role="status" className={`col-span-2 border-l-2 pl-2.5 text-[11px] text-heading ${lowShipping ? "border-down" : "border-heading"}`}>
              {!size
                ? "Pick a size and we'll estimate the shipping price."
                : lowShipping
                  ? `Below our CA$${size.price.toFixed(2)} shipping estimate. If shipping costs more, the difference comes off your pay.`
                  : n(shipping) === size.price
                    ? "Shipping estimate. Change it to your real cost, or leave it if it matches."
                    : `Your shipping price. Our estimate was CA$${size.price.toFixed(2)}.`}
            </p>
          </div>
        </fieldset>
      )}
      <div className="mt-2 flex items-end gap-2">
        <label className={`${label} w-20`}>
          Currency
          <select value={currency} disabled={cadOnly} onChange={(e) => setCurrency(e.target.value)} className={`${input} mt-1 bg-bg`}>
            {CURRENCIES.filter((c) => !cadOnly || c.code === "CAD").map((c) => (
              <option key={c.code}>{c.code}</option>
            ))}
          </select>
        </label>
        <p className="flex-1 pb-2 text-right text-[11px] text-heading">
          {cadOnly ? "Your quote" : "Client pays"} <b>{total.toFixed(2)} {currency}</b>
        </p>
      </div>
      <label className={`${label} mt-2 block`}>
        Note to the client (optional)
        <textarea
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={1000}
          placeholder="Where you'll buy it, how long it takes..."
          className="mt-1 w-full border border-line bg-transparent px-2.5 py-1.5 text-[12px] normal-case text-heading outline-none placeholder:text-text/60 focus:border-heading md:text-[11px]"
        />
      </label>

      <div className="mt-3">
        <RulesBox on="page" title="Shopper rules" rules={SHOPPER_RULES} agreed={agreed} onAgree={setAgreed} />
      </div>

      {error && (
        <p role="alert" className="pt-2 text-[11px] text-down">
          {error}
        </p>
      )}
      {confirm ? (
        // ask first, so nobody withdraws by mistake
        <div className="mt-3 border border-line p-3">
          <p className="text-[11px] text-heading">Withdraw this quote?</p>
          <div className="mt-2.5 flex gap-2">
            <button type="button" onClick={withdraw} disabled={busy} className={`${solid} flex-1`}>
              {busy ? "One moment…" : "Yes, withdraw"}
            </button>
            <button type="button" onClick={() => setConfirm(false)} disabled={busy} className={outline}>
              Keep it
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex gap-2">
          <button type="submit" disabled={busy} className={`${solid} flex-1`}>
            {busy ? "One moment…" : fresh ? "Send quote" : status === "expired" ? "Renew quote" : "Update quote"}
          </button>
          {status === "pending" && (
            <button type="button" onClick={() => setConfirm(true)} disabled={busy} className={outline}>
              Withdraw
            </button>
          )}
        </div>
      )}
    </form>
  );
}
