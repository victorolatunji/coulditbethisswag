"use client";

import { useState } from "react";
import type { Item } from "@/lib/items";
import { ItemTile } from "./ProductCard";
import { statusLabel, type ItemStatus } from "./StatusPill";

// A list of items with small filters on top. Each filter only shows when
// the items really differ on it.

const PAGE = 48; // shown at a time, so hundreds of items stay quick

type Filter = "status" | "brand" | "size" | "colour" | "released";
const FILTERS: { id: Filter; label: string; values: (i: Item) => string[] }[] = [
  { id: "status", label: "Status", values: (i) => [i.status] },
  { id: "brand", label: "Brand", values: (i) => [i.brand] },
  { id: "size", label: "Size", values: (i) => i.sizes },
  { id: "colour", label: "Colour", values: (i) => (i.colour ? [i.colour] : []) },
  { id: "released", label: "Year", values: (i) => (i.released ? [String(i.released)] : []) },
];

// items arrive newest first; these change that
const SORTS = [
  { id: "az", label: "A to Z" },
  { id: "brand", label: "By brand" },
];

const byText = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

// A small chip; the real (invisible) list sits over it so phones open
// their own picker without zooming.
function Pick({ label, none = "All", value, options, onChange }: { label: string; none?: string; value: string; options: { id: string; label: string }[]; onChange: (v: string) => void }) {
  const on = value !== "";
  return (
    <label
      className={`relative flex h-7 flex-none items-center gap-1.5 border px-2.5 text-[11px] focus-within:border-heading ${on ? "border-accent bg-accent font-semibold text-accent-text" : "border-line font-medium text-text hover:text-heading"}`}
    >
      <span className="max-w-[120px] truncate">{on ? options.find((o) => o.id === value)?.label : label}</span>
      <span aria-hidden="true" className="text-[7px]">▼</span>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 w-full cursor-pointer opacity-0">
        <option value="">{none}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ItemList({ items, saved, title }: { items: Item[]; saved: string[]; title?: React.ReactNode }) {
  const [picked, setPicked] = useState<Partial<Record<Filter, string>>>({});
  const [sort, setSort] = useState("");
  const [small, setSmall] = useState(false);
  const [limit, setLimit] = useState(PAGE);

  const filters = FILTERS.map((f) => ({
    ...f,
    options: [...new Set(items.flatMap(f.values))].sort(byText).map((v) => ({ id: v, label: f.id === "status" ? statusLabel(v as ItemStatus) : v })),
  })).filter((f) => f.options.length > 1);

  // a pick only counts while its filter is on screen
  const active = filters.filter((f) => f.options.some((o) => o.id === picked[f.id]));
  const shown = items.filter((i) => active.every((f) => f.values(i).includes(picked[f.id]!)));
  if (sort === "az") shown.sort((a, b) => byText(a.name, b.name));
  if (sort === "brand") shown.sort((a, b) => byText(a.brand, b.brand) || byText(a.name, b.name));

  return (
    <>
      <div className="flex items-center justify-between gap-3 px-4">
        <div className="flex min-w-0 items-baseline gap-2">
          {title}
          <span aria-live="polite" className="flex-none text-[11px] text-text">
            {shown.length} {shown.length === 1 ? "piece" : "pieces"}
          </span>
        </div>
        <div className="-mr-2 flex flex-none">
          {[false, true].map((s) => (
            <button
              key={String(s)}
              type="button"
              aria-label={s ? "Smaller items" : "Bigger items"}
              aria-pressed={small === s}
              onClick={() => setSmall(s)}
              className={`grid size-8 place-items-center ${small === s ? "text-heading" : "text-text/50 hover:text-heading"}`}
            >
              <Squares n={s ? 4 : 3} />
            </button>
          ))}
        </div>
      </div>

      <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 pt-1 md:flex-wrap">
        <Pick label="Sort" none="Newest" value={sort} options={SORTS} onChange={setSort} />
        {filters.map((f) => (
          <Pick
            key={f.id}
            label={f.label}
            value={active.includes(f) ? picked[f.id]! : ""}
            options={f.options}
            onChange={(v) => setPicked({ ...picked, [f.id]: v })}
          />
        ))}
        {active.length > 0 && (
          <button type="button" onClick={() => setPicked({})} className="h-7 flex-none px-1.5 text-[11px] text-text underline underline-offset-2 hover:text-heading">
            Clear
          </button>
        )}
      </div>

      {shown.length > 0 ? (
        <>
          <div className={`grid px-4 pt-4 ${small ? "grid-cols-4 gap-x-3 gap-y-4 md:grid-cols-7 lg:grid-cols-9" : "grid-cols-3 gap-x-4 gap-y-6 md:grid-cols-5 md:gap-x-6 lg:grid-cols-7"}`}>
            {shown.slice(0, limit).map((i) => (
              <ItemTile key={i.id} item={i} saved={saved.includes(i.id)} small={small} />
            ))}
          </div>
          {shown.length > limit && (
            <div className="px-4 pt-5">
              <button type="button" onClick={() => setLimit(limit + PAGE)} className="h-8 w-full border border-line text-[11px] font-semibold text-heading md:w-auto md:px-6">
                Show more
              </button>
            </div>
          )}
        </>
      ) : (
        <p className="px-4 pt-4 text-[11px] text-text">{items.length ? "No pieces match." : "Nothing listed yet. Ask a shopper."}</p>
      )}
    </>
  );
}

// the little grid icon: 3 by 3, or 4 by 4
function Squares({ n }: { n: number }) {
  const size = n === 3 ? 3 : 2;
  const step = n === 3 ? 4.5 : 3.33;
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
      {Array.from({ length: n * n }, (_, i) => (
        <rect key={i} x={(i % n) * step} y={Math.floor(i / n) * step} width={size} height={size} />
      ))}
    </svg>
  );
}
