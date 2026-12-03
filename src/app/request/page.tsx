import type { Metadata } from "next";
import { AppShell } from "@/components/ui/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata: Metadata = { title: "Name it" };

// Placeholder screen. Shows the branded empty state until this page is built.
export default function Page() {
  return (
    <AppShell>
      <EmptyState title="Name it?" body="Tell us the piece and a vetted shopper finds it. The request form is coming next." actionLabel="Back home" actionHref="/" />
    </AppShell>
  );
}
