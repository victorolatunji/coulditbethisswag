"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { AskCard } from "@/components/ui/AskCard";
import { ProductGrid } from "@/components/ui/ProductCard";
import { SaveSearch } from "@/components/ui/SaveSearch";
import type { ItemStatus } from "@/components/ui/StatusPill";
import { WORLDS, worldsFor, type World } from "@/lib/catalog";
import { itemMatches, type Item } from "@/lib/items";

const STATUSES: { id: ItemStatus; label: string }[] = [
  { id: "sourceable", label: "Sourceable" },
  { id: "rare", label: "Rare" },
  { id: "resale", label: "Resale" },
];

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={
        on
          ? "h-8 flex-none bg-accent px-3.5 text-[12px] font-bold text-accent-text"
          : "h-8 flex-none border border-line px-3.5 text-[12px] font-medium text-text hover:text-heading"
      }
    >
      {children}
    </button>
  );
}

// Results and filters. The search bar lives in the top bar (web);
// phones search in the pop-up from the floating search box.
export function SearchView({ items, myWorlds }: { items: Item[]; myWorlds: string[] }) {
  const q = (useSearchParams().get("q") ?? "").trim();
  const [world, setWorld] = useState<World | null>(null);
  const [status, setStatus] = useState<ItemStatus | null>(null);

  const results = items.filter(
    (item) =>
      (!world || item.world === world) &&
      (!status || item.status === status) &&
      (!q || itemMatches(item, q)),
  );
  const current = WORLDS.find((w) => w.id === world);

  return (
    <div className="pt-1 md:grid md:grid-cols-[200px_minmax(0,1fr)] md:gap-6 md:pt-6">
      {/* filters: swipe rows on phone, a side column on web */}
      <div className="md:px-4">
        <p className="hidden pb-2 text-[11px] font-medium uppercase text-text md:block">Worlds</p>
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 md:flex-col md:items-start md:px-0">
          <Chip on={world === null} onClick={() => setWorld(null)}>All</Chip>
          {worldsFor(myWorlds).map((w) => (
            <Chip key={w.id} on={world === w.id} onClick={() => setWorld(world === w.id ? null : w.id)}>
              {w.label}
            </Chip>
          ))}
        </div>
        <p className="hidden pb-2 pt-5 text-[11px] font-medium uppercase text-text md:block">Status</p>
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 pt-2 md:flex-col md:items-start md:px-0 md:pt-0">
          {STATUSES.map((s) => (
            <Chip key={s.id} on={status === s.id} onClick={() => setStatus(status === s.id ? null : s.id)}>
              {s.label}
            </Chip>
          ))}
        </div>
      </div>

      {/* results */}
      <section aria-live="polite" className="pt-4 md:pt-0">
        <div className="flex items-baseline justify-between px-4">
          <h1 className="font-display text-[16px] text-heading md:text-[18px]">
            {q ? `“${q}”` : (current?.label ?? "Everything")}
          </h1>
          <span className="text-[11.5px] opacity-75">
            {results.length} {results.length === 1 ? "piece" : "pieces"}
          </span>
        </div>
        {q && <SaveSearch key={q} query={q} className="px-4 pt-1" />}
        {current && <p className="px-4 pt-0.5 text-[12px] text-text">{current.mood}</p>}

        {results.length > 0 ? (
          <ProductGrid items={results} />
        ) : (
          <p className="px-4 pt-4 text-[13px] text-text">Nothing listed yet. Ask a shopper.</p>
        )}

        <AskCard href={q ? `/request?q=${encodeURIComponent(q)}` : "/request"} className="mx-4 mt-5" />
      </section>
    </div>
  );
}
