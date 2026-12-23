import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { HeatRow } from "@/components/ui/HeatChart";
import { ProductGrid } from "@/components/ui/ProductCard";
import { getHeat } from "@/lib/heat";

export const metadata: Metadata = {
  title: "Heat Chart",
  description: "The pieces to watch: sneakers, streetwear, luxury, rare collabs and more.",
};

// The weekly chart, ranked from real activity. Items we picked that haven't
// earned a rank show under it, without a number.
export default function Page() {
  return (
    <AppShell>
      <Suspense fallback={<div className="h-[400px]" />}>
        <Heat />
      </Suspense>
    </AppShell>
  );
}

async function Heat() {
  const { chart, picks } = await getHeat();
  if (!chart.length && !picks.length) return <EmptyState title="Heat Chart" body="The first chart is coming." />;
  return (
    <>
      <div className="px-4 pt-4 md:pt-8">
        <h1 className="font-display text-[17px] leading-tight text-heading md:text-[20px]">Heat Chart</h1>
        <p className="text-[12px] text-text">
          {chart.length ? "Requests, saves and searches. New every Monday." : "Our picks. Ranks land on Mondays."}
        </p>
      </div>
      {chart.length > 0 && (
        <ol className="px-4 pt-3 md:max-w-[720px]">
          {chart.map((row) => (
            <HeatRow key={row.item.id} row={row} />
          ))}
        </ol>
      )}
      {picks.length > 0 && (
        <section className={chart.length ? "pt-7" : ""}>
          {chart.length > 0 && <h2 className="px-4 font-display text-[14px] text-heading md:text-[16px]">Our picks</h2>}
          <ProductGrid items={picks} />
        </section>
      )}
    </>
  );
}
