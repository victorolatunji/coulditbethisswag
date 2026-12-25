import Link from "next/link";
import { WishlistButton } from "@/app/p/[id]/WishlistButton";
import type { Item } from "@/lib/items";
import { ItemPhoto } from "./ItemPhoto";
import { statusLabel } from "./StatusPill";

// An item in a list: the piece itself on the page, its name under it, no
// card. It lifts a little as it scrolls past (.lift in globals.css).
// No price on purpose: the price only appears in the shopper's quote.
// The whole tile opens the item's page (the title link stretches over it).
// `saved`: show the heart. `small`: the tighter list. `requested`: you've
// already asked for it (a small tag that opens Orders).
export function ItemTile({ item, saved, small = false, requested = false }: { item: Item; saved?: boolean; small?: boolean; requested?: boolean }) {
  return (
    <article className="group relative isolate min-w-0 outline-offset-4 focus-within:outline-1 focus-within:outline-heading">
      <div className="lift">
        <ItemPhoto
          src={item.photos[0]}
          px={128}
          className={`mx-auto aspect-[5/4] object-bottom transition-transform duration-200 group-hover:-translate-y-1 ${small ? "w-[80%]" : "w-[76%]"}`}
        />
      </div>
      <h3 className={`mt-2 font-medium leading-tight text-heading ${small ? "truncate text-[10px]" : "line-clamp-2 text-[11px]"}`}>
        <Link href={`/p/${item.id}`} className="outline-none after:absolute after:inset-0 after:z-10">
          {item.name}
        </Link>
      </h3>
      {requested ? (
        <Link href="/orders" className="relative z-20 mt-1 inline-block bg-accent px-1.5 py-0.5 text-[9px] font-bold uppercase text-accent-text">
          Requested
        </Link>
      ) : (
        <p className={`${small ? "truncate" : "line-clamp-2"} pt-0.5 text-[10px] text-text`}>
          {statusLabel(item.status)}
          {!small && ` · ${item.brand}`}
        </p>
      )}
      {saved !== undefined && <WishlistButton key={String(saved)} itemId={item.id} saved={saved} look="tile" />}
    </article>
  );
}

// Items in a row: swipe on a phone, a grid from tablet up
export function ProductRail({ items, requested }: { items: Item[]; requested?: Set<string> }) {
  return (
    <div className="no-scrollbar rail flex gap-4 overflow-x-auto px-4 pb-1 pt-3 md:grid md:grid-cols-5 md:gap-x-5 md:gap-y-6 md:overflow-visible lg:grid-cols-7 [&>article]:w-[92px] [&>article]:flex-none md:[&>article]:w-auto">
      {items.map((i) => (
        <ItemTile key={i.id} item={i} requested={requested?.has(i.id)} />
      ))}
    </div>
  );
}

// Items in a small grid (Our picks on Heat), four across on a phone
export function ProductGrid({ items }: { items: Item[] }) {
  return (
    <div className="grid grid-cols-4 gap-x-3 gap-y-5 px-4 pt-3 md:grid-cols-8 md:gap-x-5 lg:grid-cols-10 [&_img]:w-[82%]">
      {items.map((i) => (
        <ItemTile key={i.id} item={i} />
      ))}
    </div>
  );
}
