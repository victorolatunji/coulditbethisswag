import type { Metadata } from "next";
import { AppShell } from "@/components/ui/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata: Metadata = { title: "Me" };

// Placeholder screen. Shows the branded empty state until this page is built.
export default function Page() {
  return (
    <AppShell>
      <EmptyState title="Your profile" body="Sign in, sizes and saved pieces will live here." />
    </AppShell>
  );
}
