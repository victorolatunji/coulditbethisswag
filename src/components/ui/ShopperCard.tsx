import Link from "next/link";
import { WORLDS, type Shopper } from "@/lib/sample-data";

export function initials(name: string) {
  return name
    .replace(/\./g, "")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function worldLabels(shopper: Shopper) {
  return shopper.worlds.map((id) => WORLDS.find((w) => w.id === id)?.label ?? id);
}

// Compact shopper tile: used on the shoppers list and on Home.
export function ShopperCard({ shopper }: { shopper: Shopper }) {
  return (
    <Link
      href={`/shoppers/${shopper.handle}`}
      className="flex w-[220px] flex-none flex-col bg-card p-3 text-card-text md:w-auto"
    >
      <span className="flex items-center gap-2.5">
        <span className="grid size-10 flex-none place-items-center rounded-full bg-cobalt text-[13px] font-bold text-white">
          {initials(shopper.name)}
        </span>
        <span className="min-w-0">
          <b className="block text-[13px]">{shopper.name}</b>
          <small className="block text-[11px] text-card-muted">
            {shopper.city} · ★ {shopper.rating.toFixed(1)}
          </small>
        </span>
        <span className="ml-auto bg-cobalt px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">Vetted</span>
      </span>
      <span className="mt-2.5 line-clamp-2 text-[11.5px] text-card-muted">{worldLabels(shopper).join(" · ")}</span>
    </Link>
  );
}
