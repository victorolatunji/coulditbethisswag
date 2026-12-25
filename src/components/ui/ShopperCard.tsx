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

// A shopper in a list, inside a thin white outline with a line between each
// part: who they are, their numbers, their worlds. Used on the shoppers list,
// Home, worlds and item pages.
export function ShopperCard({ shopper }: { shopper: Shopper }) {
  const worlds = shopper.worlds.map(worldLabel);
  const facts = [
    ["Rating", shopper.rating === null ? "–" : `★ ${shopper.rating.toFixed(1)}`],
    ["Finds", String(shopper.finds)],
    ["Replies", shopper.replyTime ? (REPLIES[shopper.replyTime] ?? shopper.replyTime) : "–"],
  ];
  return (
    <Link href={`/shoppers/${shopper.handle}`} className="flex w-[212px] flex-none flex-col border border-heading/70 leading-tight text-heading hover:border-heading md:w-auto">
      <span className="flex items-center gap-2 p-2.5">
        <ShopperAvatar shopper={shopper} size={32} className="bg-accent text-accent-text" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <b className="truncate text-[11px] font-semibold">{shopper.name}</b>
            {shopper.vetted ? <VettedBadge on="page" icon /> : <NewBadge on="page" />}
          </span>
          <small className="block truncate pt-0.5 text-[10px] text-text">{shopper.city}</small>
        </span>
      </span>
      <span className="grid grid-cols-3 divide-x divide-line border-t border-line text-center">
        {facts.map(([label, value]) => (
          <span key={label} className="min-w-0 px-1 py-1.5">
            <b className="block truncate text-[11px] font-semibold">{value}</b>
            <small className="block text-[10px] text-text">{label}</small>
          </span>
        ))}
      </span>
      {worlds.length > 0 && (
        <small className="block truncate border-t border-line px-2.5 py-1.5 text-[10px] text-text">
          {worlds.slice(0, 2).join(", ")}
          {worlds.length > 2 && ` +${worlds.length - 2}`}
        </small>
      )}
    </Link>
  );
}
