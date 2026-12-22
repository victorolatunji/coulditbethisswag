import Link from "next/link";
import type { Item } from "@/lib/items";
import { ItemPhoto } from "./ItemPhoto";
import { StatusPill } from "./StatusPill";

// No price on purpose: the price only appears in the shopper's quote.
// Phone: fixed-width card in a swipe rail. Tablet and desktop: fills a grid cell.
// The whole card opens the item's page (the title link stretches over it, photo included).
export function ProductCard({ item }: { item: Item }) {
  return (
    <article className="relative isolate flex w-[152px] flex-none flex-col bg-surface p-2.5 text-surface-text outline-offset-2 transition-transform focus-within:outline-2 focus-within:outline-white hover:-translate-y-0.5 md:w-auto md:p-3">
      <span className="truncate text-[11px] text-surface-muted">{item.brand}</span>
      <h3 className="mt-0.5 line-clamp-2 min-h-[2.5em] text-[12.5px] font-semibold leading-tight md:text-[13px]">
        <Link href={`/p/${item.id}`} className="outline-none after:absolute after:inset-0 after:z-10">
          {item.name}
        </Link>
      </h3>
      <div className="relative mt-2 md:mt-3">
        <ItemPhoto src={item.photos[0]} className="aspect-square w-full" />
        <StatusPill status={item.status} className="absolute left-2 top-2" />
      </div>
    </article>
  );
}

// Cards in a row: swipe on a phone, a grid from tablet up
export function ProductRail({ items }: { items: Item[] }) {
  return (
    <div className="no-scrollbar flex gap-2.5 overflow-x-auto px-4 pt-3 md:grid md:grid-cols-2 md:gap-3 md:overflow-visible lg:grid-cols-4">
      {items.map((i) => (
        <ProductCard key={i.id} item={i} />
      ))}
    </div>
  );
}

// Cards in a grid, two across on a phone
export function ProductGrid({ items }: { items: Item[] }) {
  return (
    <div className="grid grid-cols-2 gap-2.5 px-4 pt-3 md:grid-cols-3 md:gap-3 lg:grid-cols-4 [&>article]:w-auto">
      {items.map((i) => (
        <ProductCard key={i.id} item={i} />
      ))}
    </div>
  );
}
