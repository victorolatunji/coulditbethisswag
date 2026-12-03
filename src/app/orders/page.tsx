import type { Metadata } from "next";
import { AppShell } from "@/components/ui/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata: Metadata = { title: "Orders" };

// Placeholder screen. Shows the branded empty state until this page is built.
export default function Page() {
  return (
    <AppShell>
      <EmptyState title="Nothing requested yet" body="When you ask for a piece, you can follow it here, all the way to “It was this.”" />
    </AppShell>
  );
}
