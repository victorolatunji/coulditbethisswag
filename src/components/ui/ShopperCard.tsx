import Link from "next/link";
import { worldLabel } from "@/lib/catalog";
import type { ShopperCard as Shopper } from "@/lib/requests";
import { NewBadge, VettedBadge } from "./VettedBadge";

export function initials(name: string) {
  return name
    .replace(/\./g, "")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

// short enough for the card
const REPLIES: Record<string, string> = { "Within an hour": "1 hour", "Within a few hours": "Few hrs", "Within a day": "1 day" };

// Round profile picture; shows initials until the shopper adds a photo.
export function ShopperAvatar({ shopper, size = 36, className = "" }: { shopper: { name: string; photo?: string | null }; size?: number; className?: string }) {
  return (
    <span
      className={`grid flex-none place-items-center overflow-hidden rounded-full font-bold ${className}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.3) }}
    >
      {shopper.photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={shopper.photo} alt="" className="size-full object-cover" />
      ) : (
        initials(shopper.name)
      )}
    </span>
  );
}

// Shopper card: used on the shoppers list and on Home.
// Photo and name up top, three quick numbers, then the worlds they cover.
export function ShopperCard({ shopper }: { shopper: Shopper }) {
  const worlds = shopper.worlds.map(worldLabel);
  return (
    <Link
      href={`/shoppers/${shopper.handle}`}
      className="flex w-[204px] flex-none flex-col bg-card text-card-text md:w-auto"
    >
      <span className="flex items-start gap-2.5 p-3 pb-2.5">
        <ShopperAvatar shopper={shopper} className="bg-card-accent text-card-accent-text" />
        <span className="min-w-0 flex-1">
          <b className="block truncate text-[13px] leading-tight">{shopper.name}</b>
          <small className="block text-[11px] text-card-muted">{shopper.city}</small>
          <span className="mt-1 block">{shopper.vetted ? <VettedBadge /> : <NewBadge />}</span>
        </span>
      </span>
      <span className="grid grid-cols-3 border-y border-card-muted/15 text-center">
        <span className="py-1.5">
          <b className="block text-[12px]">{shopper.rating === null ? "New" : `★ ${shopper.rating.toFixed(1)}`}</b>
          <small className="text-[10px] uppercase text-card-muted">Rating</small>
        </span>
        <span className="border-x border-card-muted/15 py-1.5">
          <b className="block text-[12px]">{shopper.finds}</b>
          <small className="text-[10px] uppercase text-card-muted">Finds</small>
        </span>
        <span className="py-1.5">
          <b className="block text-[12px]">{shopper.replyTime ? (REPLIES[shopper.replyTime] ?? shopper.replyTime) : "–"}</b>
          <small className="text-[10px] uppercase text-card-muted">Replies</small>
        </span>
      </span>
      <span className="flex flex-wrap gap-1 p-3 pt-2.5">
        {worlds.slice(0, 3).map((w) => (
          <span key={w} className="bg-surface px-2 py-0.5 text-[10px] font-medium text-surface-text">
            {w}
          </span>
        ))}
        {worlds.length > 3 && <span className="px-1 py-0.5 text-[10px] text-card-muted">+{worlds.length - 3}</span>}
      </span>
    </Link>
  );
}
