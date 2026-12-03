import type { Metadata } from "next";
import { AppShell } from "@/components/ui/AppShell";
import { SearchView } from "./SearchView";

export const metadata: Metadata = { title: "Search" };

export default function Page() {
  return (
    <AppShell>
      <SearchView />
    </AppShell>
  );
}
