import { AppShell } from "@/components/ui/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";

// Any address that doesn't exist, or a piece that's been taken down
export default function NotFound() {
  return (
    <AppShell>
      <EmptyState title="Not here" body="This page is gone or never was. A shopper can still find your piece." />
    </AppShell>
  );
}
