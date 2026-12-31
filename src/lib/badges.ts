"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { clearSeen, isOff } from "@/lib/push";
import { createClient } from "@/lib/supabase/client";

// Red number badges: what needs your attention. One small database call
// (badge_counts), refreshed when the page changes, when you come back to
// the app, when a chat message or quote arrives, and every minute.
export type Counts = Partial<Record<"orders" | "requests" | "deals" | "for_me" | "reports" | "reviews" | "accounts" | "stuck" | "emails" | "live" | "team" | "team_shop" | "me" | "me_shop" | "support" | "cases" | "cases_shop", number>>;

// which menu link shows which count
export const BADGE_FOR: Record<string, keyof Counts> = {
  "/orders": "orders",
  "/shopper/requests": "requests",
  "/shopper/deals": "live", // deals still running, until they end
  "/me": "me", // replies from our team, cases, and a strike to look at
  "/shopper/profile": "me_shop",
};
// what adds up to the number on the phone's app icon: only what needs you
// (quotes received, new messages and deal updates, requests sent to you
// personally, replies from our team, strikes), not every open request
const ICON_KEYS: Record<"client" | "shopper" | "own", (keyof Counts)[]> = {
  client: ["orders", "me"],
  shopper: ["deals", "for_me", "me_shop"],
  own: [], // the counts on the menu the page brings (useBadgeRefresher fills it)
};

let counts: Counts = {};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
let loaded = false; // counted at least once since the app opened
let busy = false;
let again = false; // asked for while busy: count once more after

export async function refreshBadges() {
  if (busy) {
    again = true;
    return;
  }
  busy = true;
  try {
    const supabase = createClient();
    const { data: session } = await supabase.auth.getSession();
    let next: Counts = {};
    if (session.session) {
      // give up after 10 seconds, so a call cut off by the phone can't block the next ones
      const { data, error } = await supabase.rpc("badge_counts").abortSignal(AbortSignal.timeout(10_000));
      if (error) return; // no signal: keep the numbers we have
      next = (data as Counts | null) ?? {};
    }
    if (!loaded || JSON.stringify(next) !== JSON.stringify(counts)) {
      loaded = true;
      counts = next;
      emit();
    }
  } finally {
    busy = false;
    if (again) {
      again = false;
      refreshBadges();
    }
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

export type BadgeSide = keyof typeof ICON_KEYS;
export function showIconNumber(side: BadgeSide) {
  if (!loaded) return; // just opened: leave the icon's number until we've counted
  const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  if (!nav.setAppBadge) return;
  const total = isOff(side) ? 0 : ICON_KEYS[side].reduce((n, k) => n + (counts[k] ?? 0), 0);
  (total > 0 ? nav.setAppBadge(total) : nav.clearAppBadge?.())?.catch(() => {});
}

// Runs once in the app shell: keeps the counts fresh and puts the total for
// this side on the phone's app icon (where the phone supports it).
export function useBadgeRefresher(side: BadgeSide, own?: { count: keyof Counts | (keyof Counts)[] }[]) {
  const pathname = usePathname();
  const c = useBadges();

  useEffect(() => {
    if (own) ICON_KEYS.own = [...new Set(own.flatMap((i) => i.count))]; // each once
  }, [own]);

  useEffect(() => {
    refreshBadges();
  }, [pathname]);

  useEffect(() => {
    const supabase = createClient();
    let t: ReturnType<typeof setTimeout> | undefined;
    let seen: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(t);
      t = setTimeout(refreshBadges, 800);
      // its alert lands about now: take it away if it's about the page on screen
      clearTimeout(seen);
      seen = setTimeout(() => clearSeen(side, false).catch(() => {}), 5000);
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
    // on its own: a live connection with one table it can't have gets nothing at all
    const team = supabase
      .channel("badges-team")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "support_messages" }, soon)
      .subscribe();
    const cases = supabase
      .channel("badges-cases")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "case_messages" }, soon)
      .subscribe();
    return () => {
      clearTimeout(t);
      clearTimeout(seen);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
      supabase.removeChannel(channel);
      supabase.removeChannel(team);
      supabase.removeChannel(cases);
    };
  }, [side]);

  // seen ones leave the phone's notification list: on a new page, on coming
  // back to the app, and when the numbers change
  useEffect(() => {
    // open requests aren't on the icon's number, so an alert about a new one
    // stays until they're looked at, or none are left
    const clear = () => clearSeen(side, loaded && ICON_KEYS[side].every((k) => !counts[k]), counts.requests ? "/shopper/requests" : undefined).catch(() => {});
    clear();
    document.addEventListener("visibilitychange", clear);
    return () => document.removeEventListener("visibilitychange", clear);
  }, [c, side, pathname]);

  // the icon's number: when the numbers change, and once more as you leave the app
  useEffect(() => {
    const show = () => showIconNumber(side);
    show();
    document.addEventListener("visibilitychange", show);
    return () => document.removeEventListener("visibilitychange", show);
  }, [c, side]);
}
