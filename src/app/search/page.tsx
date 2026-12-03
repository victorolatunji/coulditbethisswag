import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { SearchView } from "./SearchView";

export const metadata: Metadata = { title: "Search" };

export default function Page() {
  return (
    <AppShell>
      <Suspense>
        <SearchView />
      </Suspense>
    </AppShell>
  );
}
