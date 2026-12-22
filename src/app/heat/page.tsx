import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { ProductGrid } from "@/components/ui/ProductCard";
import { getItems } from "@/lib/items-server";

export const metadata: Metadata = {
  title: "Heat Chart",
  description: "The pieces to watch: sneakers, streetwear, luxury, rare collabs and more.",
};

// Until there's real activity to rank, Heat shows the items ticked
// "Show on Heat" in admin, with no made-up ranks.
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
  const items = (await getItems()).filter((i) => i.onHeat);
  if (!items.length) return <EmptyState title="Heat Chart" body="The first chart is coming." />;
  return (
    <>
      <div className="px-4 pt-4 md:pt-8">
        <h1 className="font-display text-[17px] leading-tight text-heading md:text-[20px]">Heat Chart</h1>
        <p className="text-[12px] text-text">Our picks. Weekly ranks are coming.</p>
      </div>
      <ProductGrid items={items} />
    </>
  );
}
