import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { getOpenChats } from "@/lib/deals";
import { DealList, PageTitle, shopperGate } from "../shared";

export const metadata: Metadata = { title: "Deals" };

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
  const { me, notice } = await shopperGate("/shopper/deals");
  if (!me) return notice;
  const chats = await getOpenChats();
  return (
    <>
      <PageTitle sub="Your open deal chats with clients.">Deals</PageTitle>
      <DealList deals={(chats ?? []).filter((c) => c.role === "shopper")} />
    </>
  );
}
