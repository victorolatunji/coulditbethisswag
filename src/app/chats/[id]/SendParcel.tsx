"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { DealChat } from "@/lib/chats";
import { PARCELS, type Parcel } from "@/lib/ship-prices";
import { createClient } from "@/lib/supabase/client";

const field =
  "mt-1 w-full border border-card-muted/30 bg-card px-2 text-[12px] normal-case text-card-text outline-none placeholder:text-card-muted focus:border-card-accent md:text-[11px]";
const label = "block min-w-0 text-[10px] font-medium uppercase text-card-muted";
const button = "h-8 w-full text-[11px] font-semibold disabled:opacity-60";
const SIDES = [
  ["l", "Length"],
  ["w", "Width"],
  ["h", "Height"],
] as const;
type Units = "metric" | "imperial";
const CM_PER_INCH = 2.54;
const KG_PER_LB = 0.45359237;
const WEIGHTS = { metric: ["0.5", "1", "2", "5"], imperial: ["1", "2", "5", "10"] };
// Rounded up, so the label is never too small for the parcel
const up = (n: number, places: number) => String(Math.ceil(Number((n * 10 ** places).toFixed(6))) / 10 ** places);

// At Checked, when CouldItBeThis pays: the shopper packs it and tells our team
// the size, the weight and where it ships from, so we can buy the label.
export function SendParcel({ chat }: { chat: DealChat }) {
  const router = useRouter();
  const sent = chat.buying!.parcel;
  const start = {
    l: sent ? String(sent.l) : "",
    w: sent ? String(sent.w) : "",
    h: sent ? String(sent.h) : "",
    kg: sent ? String(sent.kg) : "",
    from: sent?.from ?? chat.buying!.lastFrom ?? "",
  };
  const quoted = PARCELS.find((p) => p.id === chat.buying!.quotedParcel);
  const [open, setOpen] = useState(!sent);
  const [size, setSize] = useState<Parcel | null>(sent ? null : (quoted?.id ?? null));
  const [own, setOwn] = useState(!!sent); // they type the sides themselves
  const [units, setUnits] = useState<Units>("metric");
  const [v, setV] = useState(sent || !quoted ? start : { ...start, ...sides(quoted.id, "metric") });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (key: keyof typeof start) => (e: { target: { value: string } }) => setV({ ...v, [key]: e.target.value });

  const metric = units === "metric";
  const cm = (n: string) => (metric ? Number(n) : Number(up(Number(n) * CM_PER_INCH, 1)));
  const kg = metric ? Number(v.kg) : Number(up(Number(v.kg) * KG_PER_LB, 2));

  function pick(id: Parcel) {
    setError("");
    setSize(id);
    setOwn(false);
    setV({ ...v, ...sides(id, units) });
  }

  function switchTo(next: Units) {
    if (next === units) return;
    const toMetric = next === "metric";
    const swap = (n: string, by: number, places: number) => (Number(n) ? String(Number((toMetric ? Number(n) * by : Number(n) / by).toFixed(places))) : "");
    const side = (n: string) => swap(n, CM_PER_INCH, toMetric ? 1 : 2);
    const known = size && !own ? sides(size, next) : { l: side(v.l), w: side(v.w), h: side(v.h) };
    setV({ ...v, ...known, kg: swap(v.kg, KG_PER_LB, 2) });
    setUnits(next);
  }

  async function save() {
    if (!size && !own) return setError("Pick the parcel's size.");
    if (![v.l, v.w, v.h].every((n) => cm(n) >= 1 && cm(n) <= 300)) return setError(`Add all three sides in ${metric ? "cm" : "inches"}.`);
    if (!(kg >= 0.01 && kg <= 70)) return setError("Add the weight.");
    if (v.from.trim().length < 10) return setError("Add the full address it ships from.");
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("send_parcel", {
      p_deal: chat.id,
      p_l: cm(v.l),
      p_w: cm(v.w),
      p_h: cm(v.h),
      p_kg: kg,
      p_from: v.from,
    });
    setBusy(false);
    if (error) return setError(error.message);
    setOpen(false);
    router.refresh();
  }

  if (!open && sent) {
    return (
      <div className="space-y-2 border-t border-card-muted/15 p-2">
        <p className="text-[11px]">
          <b className="font-semibold">Sent to our team.</b> We&apos;ll tell you when your label is ready.
          <span className="block whitespace-pre-line pt-0.5 text-[10px] text-card-muted [overflow-wrap:anywhere]">
            {sent.l} × {sent.w} × {sent.h} cm, {sent.kg} kg{"\n"}
            {sent.from}
          </span>
        </p>
        <button
          type="button"
          onClick={() => {
            setV(start);
            setUnits("metric");
            setSize(null);
            setOwn(true);
            setOpen(true);
          }}
          className={`${button} border border-card-accent text-card-heading`}
        >
          Change it
        </button>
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
      className="space-y-2 border-t border-card-muted/15 p-2"
    >
      <div className="flex items-center justify-between">
        <p className="text-[11px] font-semibold text-card-heading">Your packed parcel</p>
        <div className="flex" role="group" aria-label="Units">
          {(["metric", "imperial"] as const).map((u) => (
            <button
              key={u}
              type="button"
              aria-pressed={units === u}
              onClick={() => switchTo(u)}
              className={`h-7 border px-2 text-[10px] font-semibold ${units === u ? "border-card-accent bg-card-accent text-card-accent-text" : "border-card-muted/30 text-card-muted"}`}
            >
              {u === "metric" ? "cm, kg" : "in, lb"}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Parcel size">
        {PARCELS.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={size === p.id && !own}
            onClick={() => pick(p.id)}
            className={`min-h-8 border px-1 py-1 text-[11px] font-semibold ${size === p.id && !own ? "border-card-accent bg-card-accent text-card-accent-text" : "border-card-muted/30 text-card-text"}`}
          >
            {p.label}
            <span className="block text-[10px] font-normal">{p.text}</span>
          </button>
        ))}
      </div>
      {own ? (
        <div className="grid grid-cols-3 gap-2">
          {SIDES.map(([key, name]) => (
            <label key={key} className={label}>
              {name} ({metric ? "cm" : "in"})
              <input type="number" inputMode="decimal" min={0} step="any" value={v[key]} onChange={set(key)} className={`${field} h-8`} />
            </label>
          ))}
        </div>
      ) : (
        <p className="flex items-center justify-between gap-2 text-[11px]">
          <span>{size && `About ${v.l} × ${v.w} × ${v.h} ${metric ? "cm" : "in"}`}</span>
          <button type="button" onClick={() => setOwn(true)} className="h-7 flex-none text-[11px] font-semibold text-card-heading underline underline-offset-2">
            My box is different
          </button>
        </p>
      )}
      <div>
        <label className={label}>
          Weight, packed ({metric ? "kg" : "lb"})
          <input type="number" inputMode="decimal" min={0} step="any" value={v.kg} onChange={set("kg")} className={`${field} h-8`} />
        </label>
        <div className="grid grid-cols-4 gap-2 pt-2" role="group" aria-label="Weight, up to">
          {WEIGHTS[units].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={v.kg === n}
              onClick={() => setV({ ...v, kg: n })}
              className={`h-7 border text-[10px] font-semibold ${v.kg === n ? "border-card-accent bg-card-accent text-card-accent-text" : "border-card-muted/30 text-card-text"}`}
            >
              Up to {n}
            </button>
          ))}
        </div>
      </div>
      <p className="text-[10px] text-card-muted">The size is often printed on the box. Weigh it on a bathroom scale or at the post office.</p>
      <label className={label}>
        Where it ships from
        <textarea
          rows={2}
          maxLength={300}
          value={v.from}
          onChange={set("from")}
          autoComplete="street-address"
          placeholder="Street, city, postal code, country"
          className={`${field} py-1.5`}
        />
      </label>
      <p className="text-[10px] text-card-muted">Only our team sees this address.</p>
      <div className={sent ? "grid grid-cols-2 gap-2" : ""}>
        {sent && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setError("");
              setOpen(false);
            }}
            className={`${button} border border-card-accent text-card-heading`}
          >
            Go back
          </button>
        )}
        <button type="submit" disabled={busy} className={`${button} bg-card-accent text-card-accent-text`}>
          {busy ? "One moment…" : sent ? "Save" : "Get my shipping label"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-[11px] text-card-down">
          {error}
        </p>
      )}
    </form>
  );
}

// What a parcel of this size usually measures, a little on the big side
function sides(id: Parcel, units: Units) {
  const [l, w, h] = PARCELS.find((p) => p.id === id)!.cm.map((n) => (units === "metric" ? String(n) : String(Math.ceil(n / CM_PER_INCH))));
  return { l, w, h };
}
