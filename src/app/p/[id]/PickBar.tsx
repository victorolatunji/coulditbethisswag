"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { QuestionMark } from "@/components/brand/Wordmark";
import { CONDITIONS } from "@/lib/catalog";
import { shoeSizes, UNITS, type Unit } from "@/lib/sizes";

const CONDITION_NOTES: Record<string, string> = {
  "Brand new": "Never worn",
  "Like new": "Worn once or twice",
  Used: "Signs of wear",
  Any: "Whichever comes first",
};

// Pick a size and condition, then request. Phone: a bar at the bottom that
// opens a sheet. Web: right there next to the photos.
export function PickBar({ item }: { item: { id: string; brand: string; world: string; sizes: string[] } }) {
  const shoe = shoeSizes(item);
  const [unit, setUnit] = useState<Unit>(shoe?.listed ?? "US");
  const [at, setAt] = useState<number | null>(null); // which listed size
  const [condition, setCondition] = useState(CONDITIONS[0]);
  const [open, setOpen] = useState(false);

  // Esc closes the sheet; the page behind doesn't scroll while it's open
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  const row = shoe && at !== null ? shoe.rows[at] : null;
  const size = at === null ? "" : row ? `${unit} ${row[UNITS.indexOf(unit)]}` : item.sizes[at];
  const href = `/request?${new URLSearchParams({ item: item.id, ...(size && { size }), condition })}`;

  const request = (
    <Link href={href} onClick={() => setOpen(false)} className="mt-4 flex h-9 items-center justify-center gap-1.5 bg-accent text-[12px] font-semibold text-accent-text">
      <QuestionMark size={13} /> Request this
    </Link>
  );

  const picker = (
    <>
      {item.sizes.length > 0 && (
        <div className="pb-4">
          <div className="flex h-6 items-center justify-between">
            <p className="text-[12px] font-semibold text-heading">Size</p>
            {shoe && (
              <div className="flex border border-line">
                {UNITS.map((u) => (
                  <button
                    key={u}
                    type="button"
                    aria-pressed={unit === u}
                    onClick={() => setUnit(u)}
                    className={`h-6 px-2.5 text-[10px] font-semibold ${unit === u ? "bg-accent text-accent-text" : "text-heading"}`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            )}
          </div>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(52px,1fr))] gap-1.5 pt-2">
            {item.sizes.map((s, i) => (
              <li key={s}>
                <button
                  type="button"
                  aria-pressed={at === i}
                  onClick={() => setAt(at === i ? null : i)}
                  className={`min-h-8 w-full border px-1 text-[11px] font-semibold ${at === i ? "border-accent bg-accent text-accent-text" : "border-line text-heading hover:border-heading"}`}
                >
                  {shoe ? shoe.rows[i][UNITS.indexOf(unit)] : s}
                </button>
              </li>
            ))}
          </ul>
          {row && <p className="pt-1.5 text-[10px] text-text">{UNITS.map((u, i) => `${u} ${row[i]}`).join(" = ")}, men&apos;s</p>}
        </div>
      )}
      <p className="text-[12px] font-semibold text-heading">Condition</p>
      <ul className="grid gap-1.5 pt-2">
        {CONDITIONS.map((c) => (
          <li key={c}>
            <button
              type="button"
              aria-pressed={condition === c}
              onClick={() => setCondition(c)}
              className={`flex w-full items-center justify-between border px-3 py-1.5 text-left ${condition === c ? "border-heading" : "border-line hover:border-heading"}`}
            >
              <span>
                <b className="block text-[11px] font-semibold leading-tight text-heading">{c}</b>
                <small className="text-[10px] text-text">{CONDITION_NOTES[c]}</small>
              </span>
              <span aria-hidden="true" className={`size-3 border ${condition === c ? "border-heading bg-heading" : "border-line"}`} />
            </button>
          </li>
        ))}
      </ul>
    </>
  );

  return (
    <>
      <div className="hidden pt-4 md:block">
        {picker}
        {request}
      </div>

      <div className="md:hidden">
        {open && (
          <div className="fixed inset-0 z-50 flex flex-col justify-end">
            <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="absolute inset-0 bg-black/50" />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Size and condition"
              className="relative max-h-[85dvh] overflow-y-auto bg-bg px-4 pt-4"
              style={{ paddingBottom: "calc(12px + env(safe-area-inset-bottom, 0px))" }}
            >
              {picker}
              {request}
            </div>
          </div>
        )}
        <div className="fixed inset-x-0 bottom-0 z-40 flex gap-1.5 bg-bg px-4 pt-2.5" style={{ paddingBottom: "calc(10px + env(safe-area-inset-bottom, 0px))" }}>
          <button type="button" onClick={() => setOpen(true)} className="flex h-9 min-w-0 flex-1 items-center gap-1.5 border border-line px-3 text-[11px] text-text">
            {item.sizes.length > 0 && <b className="flex-none font-semibold text-heading">{size || "Pick size"}</b>}
            <span className="truncate">{condition}</span>
            <span className="ml-auto text-[10px]">Edit</span>
          </button>
          {/* no size yet: ask for it first */}
          {item.sizes.length > 0 && !size ? (
            <button type="button" onClick={() => setOpen(true)} className="h-9 flex-none bg-accent px-6 text-[12px] font-semibold text-accent-text">
              Request this
            </button>
          ) : (
            <Link href={href} className="grid h-9 flex-none place-items-center bg-accent px-6 text-[12px] font-semibold text-accent-text">
              Request this
            </Link>
          )}
        </div>
      </div>
    </>
  );
}
