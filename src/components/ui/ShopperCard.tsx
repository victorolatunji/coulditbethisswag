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
const REPLIES: Record<string, string> = { "Within an hour": "1h", "Within a few hours": "few hrs", "Within a day": "1 day" };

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

// A shopper in a list: photo, name and quick facts straight on the page, no
// card. Used on the shoppers list, Home, worlds and item pages.
export function ShopperCard({ shopper }: { shopper: Shopper }) {
  const worlds = shopper.worlds.map(worldLabel);
  const facts = [
    shopper.rating === null ? null : `★ ${shopper.rating.toFixed(1)}`,
    `${shopper.finds} ${shopper.finds === 1 ? "find" : "finds"}`,
    shopper.replyTime ? `Replies ${REPLIES[shopper.replyTime] ?? shopper.replyTime}` : null,
  ];
  return (
    <Link href={`/shoppers/${shopper.handle}`} className="group flex w-[196px] flex-none items-start gap-2.5 text-heading md:w-auto">
      <ShopperAvatar shopper={shopper} className="bg-accent text-accent-text outline-1 outline-offset-2 outline-line group-hover:outline-heading" />
      <span className="min-w-0 flex-1 leading-tight">
        <span className="flex items-center gap-1.5">
          <b className="truncate text-[12px] font-semibold">{shopper.name}</b>
          {shopper.vetted ? <VettedBadge on="page" icon /> : <NewBadge on="page" />}
        </span>
        <small className="block truncate pt-0.5 text-[10px] text-text">{shopper.city}</small>
        <small className="block pt-0.5 text-[10px] text-heading">{facts.filter(Boolean).join(" · ")}</small>
        <small className="block truncate pt-0.5 text-[10px] text-text">
          {worlds.slice(0, 2).join(", ")}
          {worlds.length > 2 && ` +${worlds.length - 2}`}
        </small>
      </span>
    </Link>
  );
}
