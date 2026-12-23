import Link from "next/link";
import type { Item } from "@/lib/items";
import { ItemPhoto } from "./ItemPhoto";

// Pieces of the weekly Heat Chart, ranked like a music chart (lib/heat.ts).
// `pinned`: we hold it at that place, so it says Pick instead of a movement.
// Last week, peak and weeks only count ranks it earned.
export type HeatEntry = { item: Item; rank: number; pinned: boolean; lastWeek: number | null; peak: number | null; weeks: number };

// How a piece moved: "up", "down", "same", "new", "back" or "pick", with a short label.
export function heatMove({ rank, lastWeek, weeks, pinned }: Pick<HeatEntry, "rank" | "lastWeek" | "weeks" | "pinned">) {
  if (pinned) return { dir: "pick" as const, label: "Our pick" };
  if (lastWeek === null) return weeks > 1 ? { dir: "back" as const, label: "Back on the chart" } : { dir: "new" as const, label: "New" };
  if (lastWeek === rank) return { dir: "same" as const, label: "No change" };
  const n = Math.abs(lastWeek - rank);
  return lastWeek > rank
    ? { dir: "up" as const, label: `Up ${n} ${n === 1 ? "place" : "places"}` }
    : { dir: "down" as const, label: `Down ${n} ${n === 1 ? "place" : "places"}` };
}

// The little movement marker, like a music chart: ▲ up, ▼ down, = same, or a word.
export function MoveMark({ dir, label, onCard }: ReturnType<typeof heatMove> & { onCard?: boolean }) {
  const text = { up: "▲", down: "▼", same: "=", new: "NEW", back: "BACK", pick: "PICK" }[dir];
  // green rising, red falling, ash steady (darker shades on a light card)
  const colour = {
    up: onCard ? "text-card-up" : "text-up",
    down: onCard ? "text-card-down" : "text-down",
    same: onCard ? "text-card-same" : "text-same",
  };
  return (
    <span
      title={label}
      aria-label={label}
      className={
        dir === "new" || dir === "back" || dir === "pick"
          ? `px-1 text-[10px] font-bold leading-[14px] ${onCard ? "bg-card-accent text-card-accent-text" : "bg-white text-cobalt"}`
          : `text-[10px] font-bold leading-none ${colour[dir]}`
      }
    >
      {text}
    </span>
  );
}

// One row of the full chart: rank and movement, the piece, then
// last week / peak / weeks on chart, like a music chart.
export function HeatRow({ row }: { row: HeatEntry }) {
  const top = row.rank === 1;
  return (
    <li>
      <Link
        href={`/p/${row.item.id}`}
        className={`grid grid-cols-[34px_44px_minmax(0,1fr)_auto] items-center gap-2.5 px-3 md:grid-cols-[44px_56px_minmax(0,1fr)_auto] md:gap-3 py-2.5 ${top ? "bg-card text-card-text" : "border-b border-line text-heading"}`}
      >
        <span className="flex flex-col items-center gap-1">
          <span className={`font-display leading-none ${top ? "text-[22px] text-card-heading" : "text-[20px]"}`}>{row.rank}</span>
          <MoveMark {...heatMove(row)} onCard={top} />
        </span>
        <ItemPhoto src={row.item.photos[0]} px={48} className="h-9 w-full md:h-10" />
        <span className="min-w-0">
          <b className="line-clamp-2 text-[12px] leading-tight md:text-[12px]">{row.item.name}</b>
          <small className={`block truncate text-[11px] ${top ? "text-card-muted" : "text-text"}`}>{row.item.brand}</small>
        </span>
        <span className={`grid grid-cols-3 gap-1 text-center text-[11px] md:gap-2.5 font-semibold ${top ? "" : "text-heading"}`}>
          {[
            { k: "LW", v: row.lastWeek ?? "–" },
            { k: "Peak", v: row.peak ?? "–" },
            { k: "Wks", v: row.weeks || "–" },
          ].map((s) => (
            <span key={s.k} className="w-7 md:w-8">
              <span className={`block text-[10px] font-medium uppercase ${top ? "text-card-muted" : "text-text/70"}`}>{s.k}</span>
              {s.v}
            </span>
          ))}
        </span>
      </Link>
    </li>
  );
}
