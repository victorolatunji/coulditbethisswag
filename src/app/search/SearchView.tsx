"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { AskCard } from "@/components/ui/AskCard";
import { ItemList } from "@/components/ui/ItemList";
import { SaveSearch } from "@/components/ui/SaveSearch";
import { countSearch } from "@/lib/count-search";
import { WORLDS, worldsFor, type World } from "@/lib/catalog";
import { itemMatches, type Item } from "@/lib/items";

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={
        on
          ? "h-7 flex-none bg-accent px-3 text-[11px] font-bold text-accent-text"
          : "h-7 flex-none border border-line px-3 text-[11px] font-medium text-text hover:text-heading"
      }
    >
      {children}
    </button>
  );
}

// Worlds, then the results with their own small filters (ItemList). The search bar lives in the top bar (web);
// phones search in the pop-up from the floating search box.
export function SearchView({ items, myWorlds, saved }: { items: Item[]; myWorlds: string[]; saved: string[] }) {
  const q = (useSearchParams().get("q") ?? "").trim();
  const [world, setWorld] = useState<World | null>(null);

  const results = items.filter(
    (item) => (!world || item.world === world) && (!q || itemMatches(item, q)),
  );
  const current = WORLDS.find((w) => w.id === world);

  return (
    <div className="pt-1 md:grid md:grid-cols-[200px_minmax(0,1fr)] md:gap-6 md:pt-6">
      {/* filters: a swipe row on phone, a side column on web */}
      <div className="md:px-4">
        <p className="hidden pb-2 text-[10px] font-medium uppercase text-text md:block">Worlds</p>
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 md:flex-col md:items-start md:px-0">
          <Chip on={world === null} onClick={() => setWorld(null)}>All</Chip>
          {worldsFor(myWorlds).map((w) => (
            <Chip key={w.id} on={world === w.id} onClick={() => setWorld(world === w.id ? null : w.id)}>
              {w.label}
            </Chip>
          ))}
        </div>
      </div>

      {/* results */}
      <section
        className="pt-2.5 md:pt-0"
        onClick={(e) => {
          // a result opened from a search counts towards the Heat Chart
          const id = q && (e.target as HTMLElement).closest("a")?.getAttribute("href")?.match(/^\/p\/([^/?]+)$/)?.[1];
          if (id) countSearch(id);
        }}
      >
        {current && <p className="px-4 pb-0.5 text-[11px] text-text">{current.mood}</p>}
        {q && <SaveSearch key={q} query={q} className="px-4 pb-1" />}
        <ItemList
          items={results}
          saved={saved}
          title={<h1 className="truncate font-display text-[14px] text-heading md:text-[16px]">{q ? `“${q}”` : (current?.label ?? "Everything")}</h1>}
        />
        <AskCard href={q ? `/request?q=${encodeURIComponent(q)}` : "/request"} className="mx-4 mt-5" />
      </section>
    </div>
  );
}
