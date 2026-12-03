"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { QuestionMark } from "@/components/brand/Wordmark";
import { BUDGETS, CONDITIONS, PROFILE, SHOPPERS, worldsFor, type World } from "@/lib/sample-data";
import { CityField } from "./CityField";

const CURRENCIES = ["USD", "GBP", "EUR", "CAD", "JPY", "NGN"];

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={
        on
          ? "h-8 flex-none bg-accent px-3 text-[12px] font-bold text-accent-text"
          : "h-8 flex-none border border-line px-3 text-[12px] font-medium text-text hover:text-heading"
      }
    >
      {children}
    </button>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="pt-5">
      <p className="text-[11px] font-medium uppercase text-text">{label}</p>
      {hint && <p className="text-[11.5px] text-text/80">{hint}</p>}
      <div className="pt-2">{children}</div>
    </div>
  );
}

const input =
  "h-10 w-full border border-line bg-transparent px-3 text-[13px] text-heading outline-none placeholder:text-text/60 focus:border-heading";

// The "?" request: the client describes the piece, a vetted shopper quotes.
// Nothing is sent anywhere yet; this saves to Supabase once accounts exist.
export function RequestForm() {
  const params = useSearchParams();
  const [piece, setPiece] = useState(params.get("q") ?? "");
  const [world, setWorld] = useState<World | null>(null);
  const [condition, setCondition] = useState(CONDITIONS[0]);
  const [budget, setBudget] = useState(BUDGETS[0]);
  const [currency, setCurrency] = useState("USD");
  const [shopper, setShopper] = useState<string | null>(params.get("shopper"));
  const [photos, setPhotos] = useState<string[]>([]);
  const [sent, setSent] = useState(false);

  const chosen = SHOPPERS.find((s) => s.handle === shopper);

  if (sent) {
    return (
      <div className="flex min-h-[60dvh] flex-col items-start justify-center px-4 md:items-center md:text-center">
        <span className="grid size-14 place-items-center rounded-full bg-white text-cobalt">
          <QuestionMark size={26} />
        </span>
        <h1 className="font-display mt-4 text-[22px] text-heading">Request sent</h1>
        <p className="mt-1 max-w-[36ch] text-[13px] text-text">
          {chosen ? `${chosen.name} has` : "Our vetted shoppers have"} your request for “{piece}”. You&apos;ll get a
          quote in Orders, usually within a day.
        </p>
        <div className="mt-5 flex gap-2">
          <Link href="/orders" className="inline-flex h-10 items-center bg-accent px-4 text-[13px] font-semibold text-accent-text">
            Go to Orders
          </Link>
          <button
            type="button"
            onClick={() => {
              setSent(false);
              setPiece("");
              setPhotos([]);
            }}
            className="h-10 border border-line px-4 text-[13px] font-medium text-heading"
          >
            New request
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (piece.trim()) setSent(true);
      }}
      className="px-4 pb-6 pt-4 md:grid md:grid-cols-[minmax(0,1fr)_320px] md:gap-10 md:pt-8"
    >
      <div>
        <h1 className="font-display text-[22px] leading-tight text-heading md:text-[26px]">Name it?</h1>
        <p className="text-[13px] text-text">Describe the piece. A vetted shopper sources it, checks it and quotes you.</p>

        <Field label="What are you looking for?">
          <input
            required
            value={piece}
            onChange={(e) => setPiece(e.target.value)}
            placeholder='e.g. Jordan 4 "Black Cat", 2020'
            className={input}
          />
        </Field>

        <Field label="World">
          <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
            {worldsFor(PROFILE.worlds).map((w) => (
              <Chip key={w.id} on={world === w.id} onClick={() => setWorld(world === w.id ? null : w.id)}>
                {w.label}
              </Chip>
            ))}
          </div>
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Brand">
            <input placeholder="If you know it" className={input} />
          </Field>
          <Field label="Size">
            <input placeholder="e.g. US 10, M, 32" className={input} />
          </Field>
        </div>

        <Field label="Condition">
          <div className="flex flex-wrap gap-1.5">
            {CONDITIONS.map((c) => (
              <Chip key={c} on={condition === c} onClick={() => setCondition(c)}>
                {c}
              </Chip>
            ))}
          </div>
        </Field>

        <Field label="Budget" hint="Only your shopper sees this. It helps them find the right option.">
          <div className="flex flex-wrap items-center gap-1.5">
            <label htmlFor="currency" className="sr-only">
              Currency
            </label>
            <select
              id="currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="h-8 border border-line bg-bg px-2 text-[12px] font-medium text-heading"
            >
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            {BUDGETS.map((b) => (
              <Chip key={b} on={budget === b} onClick={() => setBudget(b)}>
                {b}
              </Chip>
            ))}
          </div>
        </Field>

        <Field label="Photos or links" hint="Screenshots, a listing, anything that shows the exact piece.">
          <label className="flex h-20 cursor-pointer items-center justify-center border border-dashed border-line text-[12.5px] text-text hover:text-heading">
            <input
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={(e) => setPhotos(Array.from(e.target.files ?? []).map((f) => f.name))}
            />
            {photos.length ? `${photos.length} photo${photos.length > 1 ? "s" : ""} added` : "+ Add photos or screenshots"}
          </label>
          <input type="url" placeholder="Or paste a listing link" className={`${input} mt-2`} />
        </Field>

        <Field label="Anything else?">
          <textarea
            rows={3}
            placeholder="Colourway, year, when you need it by, box or tags..."
            className={`${input} h-auto py-2`}
          />
        </Field>

        <Field label="Where's it going?">
          <CityField className={input} />
        </Field>
      </div>

      {/* who shops it, and send */}
      <aside className="md:pt-[60px]">
        <Field label="Who should shop it?">
          <ul className="border-t border-line">
            <li>
              <button
                type="button"
                onClick={() => setShopper(null)}
                aria-pressed={shopper === null}
                className="flex w-full items-center justify-between border-b border-line py-2.5 text-left"
              >
                <span>
                  <b className="block text-[12.5px] text-heading">Any vetted shopper</b>
                  <small className="text-[11px] text-text">Fastest. The best match picks it up.</small>
                </span>
                <span aria-hidden="true" className={`size-4 border ${shopper === null ? "border-heading bg-heading" : "border-line"}`} />
              </button>
            </li>
            {SHOPPERS.map((s) => (
              <li key={s.handle}>
                <button
                  type="button"
                  onClick={() => setShopper(s.handle)}
                  aria-pressed={shopper === s.handle}
                  className="flex w-full items-center justify-between border-b border-line py-2.5 text-left"
                >
                  <span>
                    <b className="block text-[12.5px] text-heading">{s.name}</b>
                    <small className="text-[11px] text-text">
                      {s.city} · ★ {s.rating.toFixed(1)} · {s.finds} finds
                    </small>
                  </span>
                  <span aria-hidden="true" className={`size-4 border ${shopper === s.handle ? "border-heading bg-heading" : "border-line"}`} />
                </button>
              </li>
            ))}
          </ul>
          <Link href="/shoppers" className="mt-2 inline-block text-[11.5px] text-text underline-offset-2 hover:underline">
            Meet the shoppers
          </Link>
        </Field>

        <button
          type="submit"
          className="mt-6 flex h-11 w-full items-center justify-center gap-2 bg-accent text-[14px] font-semibold text-accent-text"
        >
          <QuestionMark size={16} /> Send request
        </button>
        <p className="pt-2 text-[11px] text-text">Free to ask. You only pay if you accept a quote.</p>
      </aside>
    </form>
  );
}
