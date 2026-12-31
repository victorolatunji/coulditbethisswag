"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { getOpen, subscribe as subscribeHome, type MainSide } from "@/lib/home-screen";
import { askForAlerts, getAsk, keepOn, notNow, subscribe, turnOn } from "@/lib/push";
import { AppIcon, quiet } from "./AddToHome";
import { hasSearch } from "./nav-items";

const noop = () => () => {};
const isTouch = () => window.matchMedia("(pointer: coarse)").matches;

const TITLE: Record<MainSide, string> = { client: "Know when a quote lands", shopper: "Never miss a deal" };

// The small card that offers phone notifications. Same look and place as
// Add to home screen, and never both at once.
export function AlertsAsk({ side }: { side: MainSide }) {
  const pathname = usePathname();
  const openAt = useSyncExternalStore(subscribe, getAsk, () => null);
  const home = useSyncExternalStore(subscribeHome, getOpen, () => null);
  const touch = useSyncExternalStore(noop, isTouch, () => true);

  useEffect(() => {
    keepOn(side);
    if (!quiet(pathname)) return;
    const t = setTimeout(() => askForAlerts(side, pathname), 3500); // after Add to home screen had its chance
    return () => clearTimeout(t);
  }, [side, pathname]);

  if (!openAt || home || (openAt !== pathname && !quiet(pathname))) return null;
  return (
    <section
      role="dialog"
      aria-label="Turn on alerts"
      className="pop fixed inset-x-2.5 z-[45] mx-auto max-w-[360px] bg-card py-2 pl-2.5 pr-1 text-card-text shadow-[0_8px_18px_rgba(0,0,0,0.3)] outline-2 outline-bg"
      style={{ bottom: `calc(${hasSearch(pathname) ? 118 : 66}px + env(safe-area-inset-bottom, 0px))` }}
    >
      <div className="flex items-center gap-2.5">
        <AppIcon side={side} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-[12px] leading-tight text-card-heading">{pathname.includes("/cases/") ? "Know when we answer" : TITLE[side]}</h2>
          <p className="truncate text-[10px] text-card-muted">Alerts on {touch ? "your phone" : "this computer"}</p>
        </div>
        <button type="button" onClick={() => turnOn(side)} className="h-8 flex-none bg-card-accent px-3 text-[11px] font-semibold text-card-accent-text">
          Turn on
        </button>
        <button type="button" onClick={() => notNow(side)} aria-label="Not now" className="-ml-1.5 grid h-9 w-8 flex-none place-items-center text-[14px] leading-none text-card-muted">
          ×
        </button>
      </div>
    </section>
  );
}

// Right after a request is sent: render it where that shows.
export function AskForAlerts() {
  const pathname = usePathname();
  useEffect(() => {
    const t = setTimeout(() => askForAlerts("client", pathname, true), 2500);
    return () => clearTimeout(t);
  }, [pathname]);
  return null;
}
