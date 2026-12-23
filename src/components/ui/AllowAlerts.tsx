"use client";

import { useSyncExternalStore } from "react";
import { refreshBadges } from "@/lib/badges";
import type { Side } from "@/lib/home-screen";
import { canTurnOn, subscribe, turnOn } from "@/lib/push";

// iPhones only show the red number on the app icon once notifications are
// allowed, and only after a tap. This slim bar asks, once; it hides when the
// phone already said yes or no, or can't do it. With a `side` it turns on
// phone notifications too; without one (admin), only the icon number.
const canAsk = () =>
  typeof Notification !== "undefined" && "setAppBadge" in navigator && Notification.permission === "default";

export function AllowAlerts({ side, onCard, className = "" }: { side?: Side; onCard?: boolean; className?: string }) {
  const show = useSyncExternalStore(
    subscribe,
    side ? canTurnOn : canAsk,
    () => false,
  );
  if (!show) return null;
  return (
    <button
      type="button"
      onClick={async () => {
        if (side) {
          await turnOn(side);
          return refreshBadges();
        }
        await Notification.requestPermission();
        await refreshBadges();
        location.reload();
      }}
      className={`flex h-9 w-full items-center justify-between border px-3.5 text-[12px] font-semibold ${onCard ? "border-card-muted/30 text-card-heading" : "border-line text-heading"} ${className}`}
    >
      Turn on alerts <span aria-hidden="true">›</span>
    </button>
  );
}
