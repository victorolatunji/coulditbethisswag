import type { Metadata } from "next";
import { Suspense } from "react";
import { CaseList } from "@/components/cases/YourCases";
import { AppShell } from "@/components/ui/AppShell";
import { getMyCases } from "@/lib/cases-server";
import { PageTitle, shopperGate } from "../shared";

export const metadata: Metadata = { title: "Your cases" };

export default function Page() {
  return (
    <AppShell shopper>
      <div className="px-4 pt-3 md:max-w-[560px] md:pt-8">
        <Suspense fallback={<div className="mt-3 h-[120px] bg-card/60" />}>
          <List />
        </Suspense>
      </div>
    </AppShell>
  );
}

async function List() {
  const { me, notice } = await shopperGate("/shopper/cases", true);
  if (!me) return notice;
  return (
    <>
      <PageTitle>Your cases</PageTitle>
      <CaseList side="shopper" cases={await getMyCases("shopper")} />
    </>
  );
}
