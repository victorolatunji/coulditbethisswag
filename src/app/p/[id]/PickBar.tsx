"use client";

import Link from "next/link";
import { useState } from "react";
import { QuestionMark } from "@/components/brand/Wordmark";
import { CONDITIONS } from "@/lib/catalog";
import { shoeSizes, UNITS, type Unit } from "@/lib/sizes";

const CONDITION_NOTES: Record<string, string> = {
  "Brand new": "Never worn",
  "Like new": "Worn once or twice",
  Used: "Signs of wear",
  Any: "Whichever comes first",
};

const chip = (on: boolean) =>
  `h-7 border px-2.5 text-[11px] font-semibold ${on ? "border-accent bg-accent text-accent-text" : "border-line text-heading hover:border-heading"}`;

// Pick a size and condition right on the page, then request. On a phone the
// Request button stays at the bottom with what you picked next to it.
export function PickBar({ item }: { item: { id: string; brand: string; worlds: string[]; sizes: string[] } }) {
  const shoe = shoeSizes(item);
  const [unit, setUnit] = useState<Unit>(shoe?.listed ?? "US");
  const [at, setAt] = useState<number | null>(null); // which listed size
  const [condition, setCondition] = useState(CONDITIONS[0]);

  const row = shoe && at !== null ? shoe.rows[at] : null;
  const size = at === null ? "" : row ? `${unit} ${row[UNITS.indexOf(unit)]}` : item.sizes[at];
  const href = `/request?${new URLSearchParams({ item: item.id, ...(size && { size }), condition })}`;

  return (
    <>
      {item.sizes.length > 0 && (
        <section className="pt-4">
          <div className="flex h-6 items-center justify-between">
            <h2 className="text-[10px] font-medium uppercase text-text">Size</h2>
            {shoe && (
              <div className="flex gap-3">
                {UNITS.map((u) => (
                  <button
                    key={u}
                    type="button"
                    aria-pressed={unit === u}
                    onClick={() => setUnit(u)}
                    className={`h-6 border-b text-[10px] font-semibold ${unit === u ? "border-heading text-heading" : "border-transparent text-text/70 hover:text-heading"}`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            )}
          </div>
          <ul className="flex flex-wrap gap-1.5 pt-1.5">
            {item.sizes.map((s, i) => (
              <li key={s}>
                <button type="button" aria-pressed={at === i} onClick={() => setAt(at === i ? null : i)} className={`min-w-10 ${chip(at === i)}`}>
                  {shoe ? shoe.rows[i][UNITS.indexOf(unit)] : s}
                </button>
              </li>
            ))}
          </ul>
          {row && <p className="pt-1.5 text-[10px] text-text">{UNITS.map((u, i) => `${u} ${row[i]}`).join(" = ")}, men&apos;s</p>}
        </section>
      )}

      <section className="pt-3">
        <h2 className="text-[10px] font-medium uppercase leading-6 text-text">Condition</h2>
        <ul className="flex flex-wrap gap-1.5 pt-1">
          {CONDITIONS.map((c) => (
            <li key={c}>
              <button type="button" aria-pressed={condition === c} onClick={() => setCondition(c)} className={chip(condition === c)}>
                {c}
              </button>
            </li>
          ))}
        </ul>
        <p className="pt-1.5 text-[10px] text-text">{CONDITION_NOTES[condition]}</p>
      </section>

      <div
        className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 border-t border-line bg-bg px-4 pt-2 md:static md:z-auto md:border-0 md:bg-transparent md:px-0 md:pt-4"
        style={{ paddingBottom: "calc(8px + env(safe-area-inset-bottom, 0px))" }}
      >
        <p className="min-w-0 flex-1 truncate text-[11px] text-text">
          {item.sizes.length > 0 && <b className="font-semibold text-heading">{size || "Any size"}</b>}
          {item.sizes.length > 0 && " · "}
          {condition}
        </p>
        <Link href={href} className="flex h-8 flex-none items-center gap-1.5 bg-accent px-5 text-[12px] font-semibold text-accent-text">
          <QuestionMark size={12} /> Request this
        </Link>
      </div>
    </>
  );
}
