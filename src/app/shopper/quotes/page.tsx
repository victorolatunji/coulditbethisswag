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
  const quotes = board?.quotes ?? [];
  // waiting or expired (can be renewed) first; then all past ones, 5 shown
  const open = quotes.filter((q) => q.status === "pending" || q.status === "expired");
  const past = quotes.filter((q) => q.status !== "pending" && q.status !== "expired");
  return (
    <>
      <PageTitle sub="Each quote is open for 48 hours.">My quotes</PageTitle>
      <QuoteList quotes={open} empty="No quotes waiting. Find something to quote under Requests." />
      {past.length > 0 && (
        <>
          <h2 className="mt-5 text-[11px] font-medium uppercase text-text">Past quotes ({past.length})</h2>
          <QuoteList quotes={past.slice(0, 5)} />
          {past.length > 5 && (
            <details className="group">
              <summary className="mt-2 flex h-10 cursor-pointer list-none items-center justify-center border border-line text-[12.5px] font-semibold text-heading group-open:hidden">
                Show {past.length - 5} more
              </summary>
              <QuoteList quotes={past.slice(5)} />
            </details>
          )}
        </>
      )}
    </>
  );
}
