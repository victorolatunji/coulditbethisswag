"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ADMIN_OFF, showIconNumber, type BadgeSide } from "@/lib/badges";
import { inHomeApp, phoneKind } from "@/lib/home-screen";
import { checkState, getState, subscribe, turnOff, turnOn, type AlertState } from "@/lib/push";
import { useSignInFirst } from "@/lib/sign-in-first";

// The Alerts switch in Profile. It shows how it really is on this device,
// and checks again when you come back from the phone's settings. Not shown
// where alerts can't work (an iPhone outside the home screen app).
// Admins get no phone alerts: theirs is only the number on the app icon.
export function AllowAlerts({ side, onCard, className = "" }: { side: BadgeSide; onCard?: boolean; className?: string }) {
  const alerts = useSyncExternalStore(subscribe, getState, () => null);
  const [icon, setIcon] = useState<AlertState>(null);
  const [busy, setBusy] = useState(false);
  const signInFirst = useSignInFirst();
  const state = side === "admin" ? icon : alerts;

  useEffect(() => {
    const check = () => (side === "admin" ? setIcon(iconState()) : void checkState(side));
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [side]);

  async function flip() {
    if (state === "guest") return void signInFirst("/me");
    setBusy(true);
    // turning on asks the phone first thing: it must be part of the tap
    if (side === "admin") {
      if (state === "on") localStorage.setItem(ADMIN_OFF, "1");
      else if ((await Notification.requestPermission()) === "granted") localStorage.removeItem(ADMIN_OFF);
      setIcon(iconState());
    } else if (state === "on") await turnOff(side);
    else await turnOn(side);
    showIconNumber(side);
    setBusy(false);
  }

  if (!state) return null;
  const on = state === "on";
  const label = side === "admin" ? "Number on the app icon" : "Alerts on this device";
  return (
    <div className={`flex items-center justify-between gap-3 bg-card px-3.5 py-3 text-card-text ${onCard ? "border-b border-card-muted/15" : ""} ${className}`}>
      <span className="min-w-0">
        <span className="block text-[12px] font-semibold leading-tight">{label}</span>
        {state === "blocked" && (
          <span className="block pt-1 text-[11px] text-card-muted">
            {inHomeApp() && phoneKind()
              ? "Blocked. Allow notifications for this app in your phone's settings."
              : "Blocked. Allow notifications for this site in your browser's settings."}
          </span>
        )}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        disabled={busy || state === "blocked"}
        onClick={flip}
        className={`relative h-[30px] w-[50px] flex-none rounded-full transition-colors duration-200 disabled:opacity-60 ${on ? "bg-card-accent" : "bg-card-muted/30"}`}
      >
        <span
          aria-hidden="true"
          className={`absolute left-[3px] top-[3px] size-6 rounded-full shadow-[0_2px_4px_rgba(0,0,0,0.25)] transition-transform duration-200 ease-out ${on ? "translate-x-5 bg-card-accent-text" : "bg-white"}`}
        />
      </button>
    </div>
  );
}

function iconState(): AlertState {
  if (typeof Notification === "undefined" || !("setAppBadge" in navigator)) return null;
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && localStorage.getItem(ADMIN_OFF) === null ? "on" : "off";
}
