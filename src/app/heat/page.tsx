import type { Metadata } from "next";
import { AppShell } from "@/components/ui/AppShell";
import { HEAT_ROWS, HeatRow } from "@/components/ui/HeatChart";
import { HEAT_WEEK } from "@/lib/sample-data";

export const metadata: Metadata = {
  title: "Heat Chart",
  description: "The most requested pieces this week: sneakers, streetwear, luxury, rare collabs and more.",
};

// The weekly Heat Chart: the most requested pieces across every world,
// ranked like a music chart. Sample data until real requests are counted.
export default function Page() {
  const climbers = HEAT_ROWS.filter((r) => r.move.dir === "up").length;
  const newcomers = HEAT_ROWS.filter((r) => r.move.dir === "new").length;

  return (
    <AppShell>
      <div className="px-4 pt-3 md:max-w-[760px] md:pt-8">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-[26px] leading-none text-heading md:text-[32px]">Heat Chart</h1>
            <p className="pt-1 text-[12.5px] text-text">The 10 most requested pieces this week.</p>
          </div>
          <span className="flex-none text-right text-[11px] uppercase text-text">{HEAT_WEEK}</span>
        </div>
        <p className="pt-3 text-[11.5px] text-text">
          <span className="text-up">▲</span> {climbers} climbing · <span className="bg-white px-1 text-[9px] font-bold text-cobalt">NEW</span> {newcomers} new
          entries · LW last week · Peak best spot · Wks weeks on chart
        </p>
      </div>

      <ol className="mt-3 md:max-w-[760px] md:px-4">
        {HEAT_ROWS.map((row) => (
          <HeatRow key={row.id} row={row} />
        ))}
      </ol>
    </AppShell>
  );
}
