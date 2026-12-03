import type { Metadata } from "next";
import { AppShell } from "@/components/ui/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata: Metadata = { title: "Heat Charts" };

// Placeholder screen. Shows the branded empty state until this page is built.
export default function Page() {
  return (
    <AppShell>
      <EmptyState title="Heat is loading up" body="Weekly rankings for sneakers, streetwear, luxury and sports land here soon." />
    </AppShell>
  );
}
