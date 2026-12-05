import Link from "next/link";
import { HEAT_CHART, SEARCH_ITEMS, heatMove } from "@/lib/sample-data";
import { ProductArt } from "./ProductArt";

export const HEAT_ROWS = HEAT_CHART.map((row, i) => ({
  ...row,
  rank: i + 1,
  item: SEARCH_ITEMS.find((it) => it.id === row.id)!,
  move: heatMove(i + 1, row.lastWeek),
}));

// The little movement marker, like a music chart: ▲ up, ▼ down, = same, NEW.
export function MoveMark({ dir, label, onCard }: ReturnType<typeof heatMove> & { onCard?: boolean }) {
  const text = dir === "up" ? "▲" : dir === "down" ? "▼" : dir === "same" ? "=" : "NEW";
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
        dir === "new"
          ? `px-1 text-[9px] font-bold leading-[14px] ${onCard ? "bg-card-accent text-card-accent-text" : "bg-white text-cobalt"}`
          : `text-[11px] font-bold leading-none ${colour[dir]}`
      }
    >
      {text}
    </span>
  );
}

// Compact list for the Home page: top 5, then a link to the full chart.
export function HeatMini() {
  return (
    <>
      <ol className="pt-1">
        {HEAT_ROWS.slice(0, 5).map((row) => (
          <li key={row.id}>
            <Link href={`/p/${row.item.id}`} className="flex items-center gap-2.5 px-4 py-1.5">
              <span className="flex w-6 flex-none flex-col items-center gap-0.5">
                <span className="font-display text-[18px] leading-none text-heading">{row.rank}</span>
                <MoveMark {...row.move} />
              </span>
              <span className="min-w-0 text-[12.5px] font-semibold leading-tight text-heading">
                <span className="block truncate">{row.item.name}</span>
                <i className="block text-[11px] font-normal not-italic text-text">{row.move.label}</i>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <Link href="/heat" className="mx-4 mt-1 inline-block text-[11.5px] text-text underline-offset-2 hover:underline">
        Full chart
      </Link>
    </>
  );
}

// One row of the full chart: rank and movement, the piece, then
// last week / peak / weeks on chart, like a music chart.
export function HeatRow({ row }: { row: (typeof HEAT_ROWS)[number] }) {
  const top = row.rank === 1;
  return (
    <li>
      <Link
        href={`/p/${row.item.id}`}
        className={`grid grid-cols-[34px_44px_minmax(0,1fr)_auto] items-center gap-2.5 px-3 md:grid-cols-[44px_56px_minmax(0,1fr)_auto] md:gap-3 py-2.5 ${top ? "bg-card text-card-text" : "border-b border-line text-heading"}`}
      >
        <span className="flex flex-col items-center gap-1">
          <span className={`font-display leading-none ${top ? "text-[32px] text-card-heading" : "text-[24px]"}`}>{row.rank}</span>
          <MoveMark {...row.move} onCard={top} />
        </span>
        <span className="grid h-11 place-items-center bg-plate md:h-12">
          <ProductArt kind={row.item.art} width={38} />
        </span>
        <span className="min-w-0">
          <b className="line-clamp-2 text-[13px] leading-tight md:text-[13.5px]">{row.item.name}</b>
          <small className={`block truncate text-[11.5px] ${top ? "text-card-muted" : "text-text"}`}>{row.item.brand}</small>
        </span>
        <span className={`grid grid-cols-3 gap-1 text-center text-[12px] md:gap-2.5 font-semibold ${top ? "" : "text-heading"}`}>
          {[
            { k: "LW", v: row.lastWeek ?? "–" },
            { k: "Peak", v: row.peak },
            { k: "Wks", v: row.weeks },
          ].map((s) => (
            <span key={s.k} className="w-7 md:w-8">
              <span className={`block text-[9px] font-medium uppercase ${top ? "text-card-muted" : "text-text/70"}`}>{s.k}</span>
              {s.v}
            </span>
          ))}
        </span>
      </Link>
    </li>
  );
}
