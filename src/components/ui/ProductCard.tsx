import Link from "next/link";
import { WishlistButton } from "@/app/p/[id]/WishlistButton";
import type { Item } from "@/lib/items";
import { ItemPhoto } from "./ItemPhoto";
import { StatusPill, statusLabel } from "./StatusPill";

// No price on purpose: the price only appears in the shopper's quote.
// Phone: fixed-width card in a swipe rail. Tablet and desktop: fills a grid cell.
// The whole card opens the item's page (the title link stretches over it, photo included).
export function ProductCard({ item }: { item: Item }) {
  return (
    <article className="relative isolate flex w-[138px] flex-none flex-col bg-surface p-2 text-surface-text outline-offset-2 transition-transform focus-within:outline-2 focus-within:outline-white hover:-translate-y-0.5 md:w-auto md:p-2.5">
      <span className="flex h-[18px] items-center justify-between gap-1.5">
        <span className="truncate text-[10px] text-surface-muted">{item.brand}</span>
        <StatusPill status={item.status} className="flex-none" />
      </span>
      <h3 className="mt-1 line-clamp-2 min-h-[2.5em] text-[12px] font-semibold leading-tight">
        <Link href={`/p/${item.id}`} className="outline-none after:absolute after:inset-0 after:z-10">
          {item.name}
        </Link>
      </h3>
      <ItemPhoto src={item.photos[0]} low className="mt-1.5 aspect-square w-full" />
    </article>
  );
}

// The card in the item list: words on top, the item low on the card, and a
// heart to save it. `small`: three across on a phone, just the essentials.
export function ListCard({ item, saved, small }: { item: Item; saved: boolean; small: boolean }) {
  return (
    <article
      className={`relative isolate flex flex-col bg-surface text-surface-text outline-offset-2 focus-within:outline-2 focus-within:outline-white ${small ? "p-1.5 md:p-2" : "p-2 md:p-2.5"}`}
    >
      <span className={`truncate text-[10px] text-surface-muted ${small ? "" : "pr-6"}`}>
        {statusLabel(item.status)}
        {!small && ` · ${item.brand}`}
      </span>
      <h3 className={`line-clamp-2 min-h-[2.5em] font-medium leading-tight ${small ? "text-[10px]" : "pr-6 text-[12px]"}`}>
        <Link href={`/p/${item.id}`} className="outline-none after:absolute after:inset-0 after:z-10">
          {item.name}
        </Link>
      </h3>
      <ItemPhoto src={item.photos[0]} low className={`aspect-square w-full ${small ? "mt-1.5" : "mt-3"}`} />
      {!small && <WishlistButton itemId={item.id} saved={saved} look="card" />}
    </article>
  );
}

// Cards in a row: swipe on a phone, a grid from tablet up
export function ProductRail({ items }: { items: Item[] }) {
  return (
    <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pt-2.5 md:grid md:grid-cols-3 md:gap-2.5 md:overflow-visible lg:grid-cols-5">
      {items.map((i) => (
        <ProductCard key={i.id} item={i} />
      ))}
    </div>
  );
}

// Cards in a grid, two across on a phone
export function ProductGrid({ items }: { items: Item[] }) {
  return (
    <div className="grid grid-cols-2 gap-2 px-4 pt-2.5 md:grid-cols-4 md:gap-2.5 lg:grid-cols-5 [&>article]:w-auto">
      {items.map((i) => (
        <ProductCard key={i.id} item={i} />
      ))}
    </div>
  );
}
