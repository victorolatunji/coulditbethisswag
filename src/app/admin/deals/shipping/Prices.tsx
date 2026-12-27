"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AREAS, PARCELS, SPEEDS, type ShipPrice } from "@/lib/ship-prices";
import { createClient } from "@/lib/supabase/client";

const key = (p: { parcel: string; area: string; speed: string }) => `${p.parcel}-${p.area}-${p.speed}`;

// One table for each speed: parcel size against where it goes. Saving a price drops its "Estimate".
export function Prices({ prices }: { prices: ShipPrice[] }) {
  const router = useRouter();
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const changed = prices.filter((p) => typed[key(p)] !== undefined);

  async function save() {
    if (changed.some((p) => !(Number(typed[key(p)]) > 0 && Number(typed[key(p)]) <= 2000)))
      return setNote({ bad: true, text: "Every price needs to be above 0." });
    setBusy(true);
    setNote(null);
    const supabase = createClient();
    const done = await Promise.all(
      changed.map((p) =>
        supabase
          .from("ship_prices")
          .update({ price: Number(typed[key(p)]), estimate: false })
          .eq("parcel", p.parcel)
          .eq("area", p.area)
          .eq("speed", p.speed)
          .select("parcel"),
      ),
    );
    setBusy(false);
    if (done.some((r) => r.error || !r.data?.length)) return setNote({ bad: true, text: "Couldn't save all of it. Try again." });
    setTyped({});
    setNote({ bad: false, text: "Saved." });
    router.refresh();
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) save();
      }}
      className="mt-3 bg-card p-3 text-card-text"
    >
      {SPEEDS.map((speed) => (
        <section key={speed.id} aria-label={speed.label} className="pt-3 first:pt-0">
          <h2 className="pb-2 text-[10px] font-bold uppercase text-card-heading">{speed.label}</h2>
          {PARCELS.map((size) => (
            <div key={size.id} className="border-b border-card-muted/15 pb-3 pt-3 first:pt-0">
              <fieldset>
                <legend className="text-[11px] font-semibold text-card-heading">
                  {size.label} <span className="font-normal text-card-muted">· {size.text}</span>
                </legend>
                <div className="grid grid-cols-3 gap-2 pt-1">
                  {AREAS.map((area) => {
                    const p = prices.find((x) => x.parcel === size.id && x.area === area.id && x.speed === speed.id);
                    if (!p) return null;
                    return (
                      <label key={area.id} className="block min-w-0 text-[10px] text-card-muted">
                        {area.label}
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="0.01"
                          value={typed[key(p)] ?? p.price.toFixed(2)}
                          onChange={(e) => {
                            setNote(null);
                            setTyped({ ...typed, [key(p)]: e.target.value });
                          }}
                          className="mt-1 h-8 w-full border border-card-muted/30 bg-card px-2 text-[12px] text-card-text outline-none focus:border-card-accent md:text-[11px]"
                        />
                        {p.estimate && "Estimate"}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            </div>
          ))}
        </section>
      ))}
      {note && (
        <p role={note.bad ? "alert" : "status"} className={`pt-2 text-[11px] ${note.bad ? "text-card-down" : ""}`}>
          {note.text}
        </p>
      )}
      <button
        type="submit"
        disabled={busy || !changed.length}
        className="mt-3 h-8 w-full bg-card-accent text-[11px] font-semibold text-card-accent-text disabled:opacity-60"
      >
        {busy ? "One moment…" : "Save prices"}
      </button>
    </form>
  );
}
