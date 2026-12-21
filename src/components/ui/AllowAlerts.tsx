"use client";

import { useSyncExternalStore } from "react";
import { refreshBadges } from "@/lib/badges";

// iPhones only show the red number on the app icon once notifications are
// allowed, and only after a tap. This slim bar asks, once; it hides when the
// phone already said yes or no, or can't show icon numbers.
const canAsk = () =>
  typeof Notification !== "undefined" && "setAppBadge" in navigator && Notification.permission === "default";

export function AllowAlerts({ onCard, className = "" }: { onCard?: boolean; className?: string }) {
  const show = useSyncExternalStore(
    () => () => {},
    canAsk,
    () => false,
  );
  if (!show) return null;
  return (
    <button
      type="button"
      onClick={async () => {
        await Notification.requestPermission();
        await refreshBadges();
        location.reload();
      }}
      className={`flex h-11 w-full items-center justify-between border px-3.5 text-[13px] font-semibold ${onCard ? "border-card-muted/30 text-card-heading" : "border-line text-heading"} ${className}`}
    >
      Turn on alerts <span aria-hidden="true">›</span>
    </button>
  );
}
