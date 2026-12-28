import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { getOpenChats, getReceiptsNeeded } from "@/lib/deals";
import { OrderTracker } from "@/components/ui/OrderTracker";
import { DealList, PageTitle, shopperGate, SuspendedLine } from "../shared";

export const metadata: Metadata = { title: "Deals" };

const SHOWN = 5;

export default function Page() {
  return (
    <AppShell shopper>
      <div className="px-4 pt-3 md:max-w-[720px] md:pt-8">
        <Suspense fallback={<div className="mt-3 h-[200px] bg-card/60" />}>
          <Deals />
        </Suspense>
      </div>
    </AppShell>
  );
}

async function Deals() {
  const { me, notice } = await shopperGate("/shopper/deals", true);
  if (!me) return notice;
  const [open, ended, needed] = await Promise.all([getOpenChats("shopper"), getOpenChats("shopper", true), getReceiptsNeeded()]);
  const finished = (ended ?? []).filter((c) => c.role === "shopper");
  const waiting = finished.filter((c) => needed.has(c.id)); // we can't pay them yet
  const past = finished.filter((c) => !needed.has(c.id));
  return (
    <>
      <PageTitle>Deals</PageTitle>
      {me.suspended && <SuspendedLine />}
      {waiting.length > 0 && (
        <div className="mb-5 mt-3">
          <h2 className="text-[10px] font-medium uppercase text-text">Send a receipt to get paid ({waiting.length})</h2>
          <DealList deals={waiting} receipts={needed} />
        </div>
      )}
      {/* live order cards: where each deal is and what to mark next */}
      {(open ?? []).some((c) => c.role === "shopper") ? (
        <OrderTracker deals={(open ?? []).filter((c) => c.role === "shopper")} side="shopper" base="/shopper/chats" />
      ) : (
        <p className="mt-3 text-[11px] text-text">No live deals yet.</p>
      )}
      {past.length > 0 && (
        <>
          <h2 className="mt-5 text-[10px] font-medium uppercase text-text">Past deals ({past.length})</h2>
          <DealList deals={past.slice(0, SHOWN)} />
          {past.length > SHOWN && (
            <details className="group">
              <summary className="mt-2 flex h-9 cursor-pointer list-none items-center justify-center border border-line text-[11px] font-semibold text-heading group-open:hidden">
                Show {past.length - SHOWN} more
              </summary>
              <DealList deals={past.slice(SHOWN)} />
            </details>
          )}
        </>
      )}
    </>
  );
}
