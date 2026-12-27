import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { canQuote, getShopperDashboard } from "@/lib/requests";
import { PageTitle, Paused, RequestList, shopperGate } from "../shared";

export const metadata: Metadata = { title: "Requests" };

// Open requests sent to me or to any vetted shopper that I haven't
// quoted on, or where I withdrew my quote.
export default function Page() {
  return (
    <AppShell shopper>
      <div className="px-4 pt-3 md:max-w-[720px] md:pt-8">
        <Suspense fallback={<div className="mt-3 h-[200px] bg-card/60" />}>
          <Requests />
        </Suspense>
      </div>
    </AppShell>
  );
}

async function Requests() {
  const { me, notice } = await shopperGate("/shopper/requests");
  if (!me) return notice;
  if (me.paused) {
    return (
      <>
        <PageTitle>Requests</PageTitle>
        <Paused until={me.pausedUntil} />
      </>
    );
  }
  const board = await getShopperDashboard();
  const open = (board?.requests ?? []).filter(canQuote);
  // your worlds first; the rest one tap away (already open if that's all there is)
  const mine = open.filter((r) => r.inMyWorlds);
  const other = open.filter((r) => !r.inMyWorlds);
  return (
    <>
      <PageTitle>Requests</PageTitle>
      <RequestList requests={mine} empty="No open requests in your worlds right now." />
      {other.length > 0 && (
        <details className="mt-5" open={!mine.length}>
          <summary className="cursor-pointer text-[11px] font-semibold text-heading underline underline-offset-2">
            Other worlds ({other.length})
          </summary>
          <RequestList requests={other} />
        </details>
      )}
    </>
  );
}
