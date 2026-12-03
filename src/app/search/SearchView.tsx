"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { ProductCard } from "@/components/ui/ProductCard";
import { SearchBar } from "@/components/ui/SearchBar";
import type { ItemStatus } from "@/components/ui/StatusPill";
import { PROFILE, SEARCH_ITEMS, WORLDS, worldsFor, type World } from "@/lib/sample-data";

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

// Results and filters. The search bar itself lives in the top bar (web)
// and the dock (phone), and writes what you type into the URL (?q=).
// Sample items for now; real items come from Supabase later.
export function SearchView() {
  const q = (useSearchParams().get("q") ?? "").trim().toLowerCase();
  const [world, setWorld] = useState<World | null>(null);
  const [status, setStatus] = useState<ItemStatus | null>(null);

  const results = SEARCH_ITEMS.filter(
    (item) =>
      (!world || item.world === world) &&
      (!status || item.status === status) &&
      (!q || `${item.brand} ${item.name} ${item.world}`.toLowerCase().includes(q)),
  );
  const current = WORLDS.find((w) => w.id === world);

  return (
    <div className="pt-1 md:grid md:grid-cols-[200px_minmax(0,1fr)] md:gap-6 md:pt-6">
      {/* phone: the search field sits at the top of this page (web uses the top bar) */}
      <SearchBar className="mx-4 mb-3 md:hidden" />
      {/* filters: swipe rows on phone, a side column on web */}
      <div className="md:px-4">
        <p className="hidden pb-2 text-[11px] font-medium uppercase text-text md:block">Worlds</p>
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 md:flex-col md:items-start md:px-0">
          <Chip on={world === null} onClick={() => setWorld(null)}>All</Chip>
          {worldsFor(PROFILE.worlds).map((w) => (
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
        {current && <p className="px-4 pt-0.5 text-[12px] text-text">{current.mood}</p>}

        {results.length > 0 ? (
          <div className="grid grid-cols-2 gap-2.5 px-4 pt-3 md:grid-cols-3 md:gap-3 lg:grid-cols-4 [&>article]:h-auto [&>article]:w-auto">
            {results.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        ) : (
          <p className="px-4 pt-4 text-[13px] text-text">Nothing listed yet. That is exactly what our shoppers are for.</p>
        )}

        <Link
          href="/request"
          className="mx-4 mt-5 flex items-center justify-between bg-card p-3 text-card-text md:max-w-[460px]"
        >
          <span>
            <b className="block text-[12.5px]">Can&apos;t find it?</b>
            <small className="text-[11px] text-card-muted">Send a request. A vetted shopper takes it from there.</small>
          </span>
          <span className="font-bold text-card-heading" aria-hidden="true">›</span>
        </Link>
      </section>
    </div>
  );
}
