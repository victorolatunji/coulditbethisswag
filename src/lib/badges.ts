"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";

// Red number badges: what needs your attention. One small database call
// (badge_counts), refreshed when the page changes, when you come back to
// the app, when a chat message or quote arrives, and every minute.
export type Counts = Partial<Record<"orders" | "requests" | "deals" | "for_me" | "reports" | "reviews" | "accounts", number>>;

// which menu link shows which count
export const BADGE_FOR: Record<string, keyof Counts> = {
  "/orders": "orders",
  "/shopper/requests": "requests",
  "/shopper/deals": "deals",
  "/admin/reports": "reports",
  "/admin/reviews": "reviews",
  "/admin/accounts": "accounts",
};
// what adds up to the number on the phone's app icon: only what needs you
// (quotes received, new messages and deal updates, requests sent to you
// personally), not every open request
const ICON_KEYS: Record<"client" | "shopper" | "admin", (keyof Counts)[]> = {
  client: ["orders"],
  shopper: ["deals", "for_me"],
  admin: ["reports", "reviews", "accounts"],
};

let counts: Counts = {};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
let busy = false;

export async function refreshBadges() {
  if (busy) return;
  busy = true;
  try {
    const supabase = createClient();
    const { data: session } = await supabase.auth.getSession();
    const next: Counts = session.session ? (((await supabase.rpc("badge_counts")).data as Counts | null) ?? {}) : {};
    if (JSON.stringify(next) !== JSON.stringify(counts)) {
      counts = next;
      emit();
    }
  } finally {
    busy = false;
  }
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

// TopNav and BottomNav both read this; only one copy (in the shell) runs the refreshing
export function useBadges() {
  return useSyncExternalStore(
    subscribe,
    () => counts,
    () => counts,
  );
}

// Runs once in the app shell: keeps the counts fresh and puts the total for
// this side on the phone's app icon (where the phone supports it).
export function useBadgeRefresher(side: "client" | "shopper" | "admin") {
  const pathname = usePathname();
  const c = useBadges();

  useEffect(() => {
    refreshBadges();
  }, [pathname]);

  useEffect(() => {
    const supabase = createClient();
    let t: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(t);
      t = setTimeout(refreshBadges, 800);
    };
    const onShow = () => document.visibilityState === "visible" && refreshBadges();
    document.addEventListener("visibilitychange", onShow);
    const timer = setInterval(() => document.visibilityState === "visible" && refreshBadges(), 60_000);
    // live: only rows this person may see arrive here
    const channel = supabase
      .channel("badges")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, soon)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "quotes" }, soon)
      .subscribe();
    return () => {
      clearTimeout(t);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    const total = ICON_KEYS[side].reduce((n, k) => n + (c[k] ?? 0), 0);
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (!nav.setAppBadge) return;
    (total > 0 ? nav.setAppBadge(total) : nav.clearAppBadge?.())?.catch(() => {});
  }, [c, side]);
}
