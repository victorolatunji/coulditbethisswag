import { AppShell } from "@/components/ui/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { ITEMS } from "./nav";

// A wrong admin address, for admins (anyone else gets the client one)
export default function NotFound() {
  return (
    <AppShell own={ITEMS}>
      <EmptyState title="Not here" body="This page is gone or never was." actionLabel="Back to home" actionHref="/admin" />
    </AppShell>
  );
}
