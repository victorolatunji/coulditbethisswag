"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { refreshBadges } from "@/lib/badges";
import { COURIERS } from "@/lib/couriers";
import type { Buying } from "@/lib/admin";
import { cad } from "@/lib/pay-words";
import { createClient } from "@/lib/supabase/client";
import { tidyMoney } from "@/lib/tidy";
import { badProof, uploadProof } from "@/lib/upload-receipt";

// We pay for this one: where to buy it, then note what we paid the store.
// Once the piece is checked, the shopper gets our shipping label from here.
export function BuyingCard({
  deal,
  buying,
  item,
  shipping,
  estimate,
  express,
  step,
  priceWaits,
}: {
  deal: string;
  buying: Buying;
  item: number;
  shipping: number;
  estimate: number | null; // ours, for the shipping they quoted
  express: boolean;
  step: "before" | "ship" | "after";
  priceWaits: boolean;
}) {
  const link = (buying.link ?? buying.where)?.match(/https?:\/\/\S+/)?.[0];
  return (
    <div className="mt-2 bg-card p-3 text-card-text">
      <b className="text-[11px]">We buy this one</b>
      {buying.where ? (
        <p className="mt-1.5 whitespace-pre-line border-l-2 border-card-accent pl-2.5 text-[11px] [overflow-wrap:anywhere]">
          {buying.where}
          {buying.call && <span className="block">Call: {buying.call}</span>}
          {buying.price && <b className="block pt-0.5">{cad(buying.price)}</b>}
          {link && (
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="block pt-0.5 font-semibold text-card-heading underline underline-offset-2"
            >
              Open the link
            </a>
          )}
        </p>
      ) : (
        <p className="mt-1 text-[11px] text-card-muted">The shopper hasn&apos;t told us where to buy it yet.</p>
      )}
      {buying.paid !== null ? (
        <p className="mt-2 text-[11px]">✓ Paid the store {cad(buying.paid)}</p>
      ) : buying.refused !== null ? (
        <p className="mt-2 text-[11px] text-card-muted">You said we can&apos;t pay this shop. The shopper finds another one, buys it, or cancels.</p>
      ) : priceWaits ? (
        <p className="mt-2 text-[11px] text-card-muted">Don&apos;t pay yet: the client has to answer the new price first.</p>
      ) : (
        <>
          <Paid deal={deal} what="item" max={item} start={buying.price} label="Paid to the store (CA$)" button="We paid the store" />
          {buying.asked && <CantPay deal={deal} />}
        </>
      )}
      {buying.paid !== null &&
        shipping > 0 &&
        (step === "before" ? (
          <p className="mt-1 text-[11px] text-card-muted">Next: the shipping label, once the receipt is approved.</p>
        ) : step === "ship" && !buying.parcel && !buying.sent ? (
          <p className="mt-1 text-[11px] text-card-muted">Next: the shipping label, once the shopper sends the parcel&apos;s size.</p>
        ) : step === "ship" || buying.sent ? (
          <LabelCard deal={deal} buying={buying} quoted={shipping} estimate={estimate} express={express} canSend={step === "ship"} />
        ) : buying.label !== null ? (
          <p className="mt-1 text-[11px]">✓ Shipping label {cad(buying.label)}</p>
        ) : (
          <Paid deal={deal} what="label" max={null} start={null} label="Shipping label (CA$)" button="We paid the label" />
        ))}
    </div>
  );
}

// Our shipping label: the file, courier and tracking number go to the shopper
function LabelCard({ deal, buying, quoted, estimate, express, canSend }: { deal: string; buying: Buying; quoted: number; estimate: number | null; express: boolean; canSend: boolean }) {
  const router = useRouter();
  const sent = buying.sent;
  const listed = !sent || COURIERS.includes(sent.courier);
  const [open, setOpen] = useState(!sent);
  const [courier, setCourier] = useState(sent ? (listed ? sent.courier : "Other") : "");
  const [other, setOther] = useState(listed ? "" : sent!.courier);
  const [number, setNumber] = useState(sent?.tracking ?? "");
  const [cost, setCost] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const box =
    "mt-1 h-8 w-full border border-card-muted/30 bg-card px-2 text-[12px] normal-case text-card-text outline-none focus:border-card-accent md:text-[11px]";
  const small = "mt-2 block text-[10px] font-medium uppercase text-card-muted";

  // dearer than the quote: we cover it, but the part up to our estimate
  // comes off their pay (low_shipping in the database)
  const over = buying.label === null ? Math.max(0, Math.round((Number(cost) - quoted) * 100) / 100) : 0;
  const theirs = over > 0 && estimate !== null ? Math.max(0, Math.round((Math.min(Number(cost), estimate) - quoted) * 100) / 100) : 0;
  const ours = Math.round((over - theirs) * 100) / 100;
  const left = buying.margin === null ? null : Math.round((buying.margin - ours) * 100) / 100;

  async function save() {
    const name = courier === "Other" ? other.trim() : courier;
    if (!name) return setError("Pick the courier.");
    if (!number.trim()) return setError("Add the tracking number.");
    if (buying.label === null && !(Number(cost) > 0)) return setError("Add what the label cost.");
    if (!file) return setError("Add the label.");
    const bad = badProof(file, "The label");
    if (bad) return setError(bad);
    setBusy(true);
    setError("");
    const up = await uploadProof(deal, file).catch(() => ({ error: "It didn't upload. Try again." }));
    if ("error" in up) {
      setBusy(false);
      return setError(up.error);
    }
    const { error } = await createClient().rpc("send_label", {
      p_deal: deal,
      p_amount: buying.label ?? Number(cost),
      p_courier: name,
      p_tracking: number,
      p_path: up.path,
    });
    setBusy(false);
    if (error) return setError(error.message);
    setOpen(false);
    refreshBadges();
    router.refresh();
  }

  if (sent && !open) {
    return (
      <div className="mt-2 text-[11px]">
        <p>
          ✓ Label sent to the shopper{buying.label !== null && ` · ${cad(buying.label)}`}
          {buying.extra > 0 && <span className="block text-card-muted">{cad(buying.extra)} of it comes off their pay</span>}
          <span className="block text-card-muted [overflow-wrap:anywhere]">
            {sent.courier} {sent.tracking}
          </span>
        </p>
        <p className="flex gap-4 pt-1 font-semibold text-card-heading">
          {sent.url && (
            <a href={sent.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
              See the label
            </a>
          )}
          {canSend && (
            <button type="button" onClick={() => setOpen(true)} className="underline underline-offset-2">
              Send a new one
            </button>
          )}
        </p>
      </div>
    );
  }
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) save();
      }}
      className="mt-2 border-t border-card-muted/15 pt-2"
    >
      <b className="text-[11px]">Shipping label for the shopper</b>
      {buying.parcel && (
        <p className="mt-1 border-l-2 border-card-accent pl-2.5 text-[11px]">
          {buying.parcel.l} × {buying.parcel.w} × {buying.parcel.h} cm, {buying.parcel.kg} kg
          <span className="block whitespace-pre-line [overflow-wrap:anywhere]">From: {buying.parcel.from}</span>
          <b className="block pt-0.5">
            {express && "Send it Express · "}Quoted shipping {cad(quoted)}
          </b>
        </p>
      )}
      {buying.label === null && (
        <label className={small}>
          What the label costs (CA$)
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={cost}
            onChange={(e) => setCost(e.target.value)}
            placeholder="0.00"
            className={box}
          />
        </label>
      )}
      {over > 0 && (
        <p className="mt-2 border-l-2 border-card-down pl-2.5 text-[11px]">
          {cad(over)} over the quote. {theirs > 0 && `${cad(theirs)} comes off the shopper's pay. `}
          {ours > 0 && `We cover ${theirs > 0 ? cad(ours) : "it"}. Try a cheaper courier first.`}
          {ours > 0 && left !== null && (
            <b className="block font-semibold">{left < 0 ? `We lose about ${cad(-left)} on this deal.` : `We still keep about ${cad(left)} on this deal.`}</b>
          )}
        </p>
      )}
      <label className={small}>
        Courier
        <select value={courier} onChange={(e) => setCourier(e.target.value)} className={box}>
          <option value="" disabled>
            Pick one
          </option>
          {[...COURIERS, "Other"].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      {courier === "Other" && (
        <label className={small}>
          Courier&apos;s name
          <input value={other} onChange={(e) => setOther(e.target.value)} maxLength={30} className={box} />
        </label>
      )}
      <label className={small}>
        Tracking number
        <input
          value={number}
          onChange={(e) => setNumber(e.target.value)}
          maxLength={50}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          className={box}
        />
      </label>
      <label className="mt-2 flex h-8 cursor-pointer items-center justify-center border border-dashed border-card-accent px-2 text-[11px] font-semibold text-card-heading focus-within:outline focus-within:outline-2">
        <span className="truncate">{file ? `✓ ${file.name}` : "Add the label (PDF or photo)"}</span>
        <input
          type="file"
          accept="application/pdf,image/*"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setFile(f);
            setError("");
          }}
        />
      </label>
      {error && (
        <p role="alert" className="pt-1.5 text-[11px] text-card-down">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className="mt-2 h-8 w-full bg-card-accent text-[11px] font-semibold text-card-accent-text disabled:opacity-60">
        {busy ? "One moment…" : "Send to the shopper"}
      </button>
    </form>
  );
}

// The shop won't take a payment from us: the shopper picks what happens next
function CantPay({ deal }: { deal: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("This shop only takes payment in person.");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("cant_pay", { p_deal: deal, p_note: note });
    setBusy(false);
    if (error) return setError(error.message);
    refreshBadges();
    router.refresh();
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-2 h-7 text-[11px] font-semibold text-card-heading underline underline-offset-2">
        We can&apos;t pay this shop
      </button>
    );
  }
  return (
    <div className="mt-2">
      <label className="block text-[10px] font-medium uppercase text-card-muted">
        Why (the shopper sees this)
        <textarea
          rows={2}
          maxLength={300}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="mt-1 w-full border border-card-muted/30 bg-transparent px-2 py-1.5 text-[12px] normal-case text-card-text outline-none focus:border-card-accent md:text-[11px]"
        />
      </label>
      <div className="mt-1 grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => setOpen(false)}
          className="h-8 border border-card-accent text-[11px] font-semibold text-card-heading disabled:opacity-60"
        >
          Go back
        </button>
        <button type="button" disabled={busy} onClick={save} className="h-8 bg-card-accent text-[11px] font-semibold text-card-accent-text disabled:opacity-60">
          {busy ? "One moment…" : "Tell the shopper"}
        </button>
      </div>
      {error && (
        <p role="alert" className="pt-1 text-[11px] text-card-down">
          {error}
        </p>
      )}
    </div>
  );
}

function Paid({
  deal,
  what,
  max,
  start,
  label,
  button,
}: {
  deal: string;
  what: "item" | "label";
  max: number | null;
  start: number | null;
  label: string;
  button: string;
}) {
  const router = useRouter();
  const [amount, setAmount] = useState(start ? Number(start).toFixed(2) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    const n = Number(amount);
    if (!(n > 0)) return setError("Add the amount.");
    if (!window.confirm(`Note ${cad(n)} as paid? You can't change it later.`)) return;
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("we_paid", { p_deal: deal, p_what: what, p_amount: n });
    if (!error) await tidyMoney();
    setBusy(false);
    if (error) return setError(error.message);
    refreshBadges();
    router.refresh();
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) save();
      }}
      className="mt-2"
    >
      <div className="flex items-end gap-2">
        <label className="min-w-0 flex-1 text-[10px] font-medium uppercase text-card-muted">
          {label}
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            className="mt-1 h-8 w-full border border-card-muted/30 bg-transparent px-2 text-[12px] text-card-text outline-none focus:border-card-accent md:text-[11px]"
          />
        </label>
        <button type="submit" disabled={busy} className="h-8 flex-none bg-card-accent px-3 text-[11px] font-semibold text-card-accent-text disabled:opacity-60">
          {busy ? "One moment…" : button}
        </button>
      </div>
      {max !== null && <p className="pt-1 text-[10px] text-card-muted">Never more than the quote: {cad(max)}.</p>}
      {error && (
        <p role="alert" className="pt-1 text-[11px] text-card-down">
          {error}
        </p>
      )}
    </form>
  );
}
