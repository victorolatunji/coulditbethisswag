import type { Metadata } from "next";
import { AppShell } from "@/components/ui/AppShell";
import { ShopperCard } from "@/components/ui/ShopperCard";
import { SHOPPERS } from "@/lib/sample-data";

export const metadata: Metadata = {
  title: "Shoppers",
  description: "Personal shoppers in cities worldwide, rated by clients. Pick one, or let the best match take your request.",
};

export default function Page() {
  return (
    <AppShell>
      <div className="px-4 pt-4 md:pt-8">
        <h1 className="font-display text-[22px] leading-tight text-heading md:text-[26px]">The shoppers</h1>
        <p className="max-w-[52ch] text-[13px] text-text">
          Rated by clients. Look for the Vetted badge.
        </p>
      </div>
      <div className="grid gap-2.5 px-4 pt-5 md:grid-cols-2 md:gap-3 lg:grid-cols-4 [&>a]:w-auto">
        {SHOPPERS.map((s) => (
          <ShopperCard key={s.handle} shopper={s} />
        ))}
      </div>
    </AppShell>
  );
}
