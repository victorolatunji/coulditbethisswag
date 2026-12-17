import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { getShopperDashboard } from "@/lib/requests";
import { PageTitle, QuoteList, shopperGate } from "../shared";

export const metadata: Metadata = { title: "My quotes" };

export default function Page() {
  return (
    <AppShell shopper>
      <div className="px-4 pt-3 md:max-w-[720px] md:pt-8">
        <Suspense fallback={<div className="mt-3 h-[200px] bg-card/60" />}>
          <Quotes />
        </Suspense>
      </div>
    </AppShell>
  );
}

async function Quotes() {
  const { me, notice } = await shopperGate("/shopper/quotes");
  if (!me) return notice;
  const board = await getShopperDashboard();
  return (
    <>
      <PageTitle sub="Each quote is open for 48 hours.">My quotes</PageTitle>
      <QuoteList quotes={board?.quotes ?? []} />
    </>
  );
}
