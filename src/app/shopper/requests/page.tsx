import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { getShopperDashboard } from "@/lib/requests";
import { PageTitle, RequestList, shopperGate } from "../shared";

export const metadata: Metadata = { title: "Requests" };

// Open requests sent to me or to any vetted shopper that I haven't quoted on.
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
  const board = await getShopperDashboard();
  return (
    <>
      <PageTitle sub="Sent to you, or to any vetted shopper.">Requests</PageTitle>
      <RequestList requests={(board?.requests ?? []).filter((r) => !r.myQuote)} />
    </>
  );
}
