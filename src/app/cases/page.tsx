import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CaseList } from "@/components/cases/YourCases";
import { AppShell } from "@/components/ui/AppShell";
import { getMyCases } from "@/lib/cases-server";
import { getUserId } from "@/lib/deals";

export const metadata: Metadata = { title: "Your cases" };

export default function Page() {
  return (
    <AppShell>
      <div className="px-4 pt-3 md:max-w-[560px] md:pt-8">
        <h1 className="font-display text-[14px] text-heading md:text-[16px]">Your cases</h1>
        <Suspense fallback={<div className="mt-3 h-[120px] bg-card/60" />}>
          <List />
        </Suspense>
      </div>
    </AppShell>
  );
}

async function List() {
  if (!(await getUserId())) {
    return (
      <Link href="/login?next=/cases" className="mt-3 inline-flex h-9 items-center bg-accent px-4 text-[11px] font-semibold text-accent-text">
        Sign in
      </Link>
    );
  }
  return <CaseList side="client" cases={await getMyCases("client")} />;
}
