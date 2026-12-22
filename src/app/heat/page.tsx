import type { Metadata } from "next";
import { AppShell } from "@/components/ui/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata: Metadata = {
  title: "Heat Chart",
  description: "The most requested pieces each week: sneakers, streetwear, luxury, rare collabs and more.",
};

// The weekly Heat Chart. It starts once there's real activity to rank.
export default function Page() {
  return (
    <AppShell>
      <EmptyState title="Heat Chart" body="The first chart is coming." />
    </AppShell>
  );
}
