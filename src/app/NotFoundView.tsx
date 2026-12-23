"use client";

import { usePathname } from "next/navigation";
import { AppShell } from "@/components/ui/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { sideOf } from "@/lib/sides";

// Not found, on whichever side the address belongs to: a wrong /shopper/…
// address keeps the shopper menus, a wrong /admin/… one the admin menus.
export function NotFoundView() {
  const side = sideOf(usePathname() ?? "/");
  return (
    <AppShell shopper={side === "shopper"} admin={side === "admin"}>
      {side === "client" ? (
        <EmptyState title="Not here" body="This page is gone or never was. A shopper can still find your piece." />
      ) : (
        <EmptyState
          title="Not here"
          body="This page is gone or never was."
          actionLabel="Back to home"
          actionHref={side === "shopper" ? "/shopper" : "/admin"}
        />
      )}
    </AppShell>
  );
}
