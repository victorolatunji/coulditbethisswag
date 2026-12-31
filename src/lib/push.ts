"use client";

import { createClient } from "@/lib/supabase/client";
import { asksHeld, getOpen, inHomeApp, justClosed, PAGES_FIRST, pagesSeen, type Side } from "@/lib/home-screen";

// Phone notifications. Phones only turn them on after the person's own tap,
// so a small card asks at a good moment (components/ui/AlertsAsk.tsx), and
// Profile has a switch. Once allowed, everything is on.
const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const AGAIN_AFTER = 30 * 24 * 3600_000; // "Not now" keeps it away for 30 days
const askedKey = (side: Side) => `swag-alerts-${side}`;
const offKey = (side: Side) => `swag-alerts-off-${side}`; // switched off in Profile, on this device
const SENT_KEY = "swag-alerts-sent"; // this person has sent a request

// iPhones: only inside the home screen app (iOS 16.4 or later)
const supported = () => Boolean(KEY) && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
export const isOff = (side: Side) => localStorage.getItem(offKey(side)) !== null;

// ---- the card: open or not, and on which page it was opened ----
let openAt: string | null = null;
const listeners = new Set<() => void>();
function set(at: string | null) {
  openAt = at;
  listeners.forEach((l) => l());
}
export const getAsk = () => openAt;
export function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

const signedIn = async () => (await createClient().auth.getSession()).data.session?.user.id ?? null;

// a good moment: always inside the home screen app and on the shopper side;
// for clients in a browser, once they've looked around or sent a request.
// (An iPhone in a Safari tab can't have alerts: it gets Add to home screen.)
export async function askForAlerts(side: Side, path: string, justSent = false) {
  if (justSent) localStorage.setItem(SENT_KEY, "1");
  if (asksHeld() || openAt || getOpen() || justClosed() || !supported() || Notification.permission !== "default" || isOff(side)) return;
  if (side === "client" && !inHomeApp() && !localStorage.getItem(SENT_KEY) && pagesSeen(side) < PAGES_FIRST) return;
  if (Date.now() - Number(localStorage.getItem(askedKey(side)) ?? 0) < AGAIN_AFTER) return;
  if ((await signedIn()) && location.pathname === path) set(path);
}
export function notNow(side: Side) {
  localStorage.setItem(askedKey(side), String(Date.now()));
  set(null);
}

function keyBytes() {
  const b64 = KEY!.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0));
}

// signs this phone up, and tells the database which side uses it
async function signUp(side: Side) {
  await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  const worker = await navigator.serviceWorker.ready;
  const key = keyBytes();
  let sub = await worker.pushManager.getSubscription();
  // made with an older key: it can't be used any more
  const old = sub?.options.applicationServerKey;
  if (sub && old && String(new Uint8Array(old)) !== String(key)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const { keys } = sub.toJSON();
  const { error } = await createClient().rpc("save_push", {
    p_endpoint: sub.endpoint,
    p_p256dh: keys?.p256dh ?? "",
    p_auth: keys?.auth ?? "",
    p_side: side,
    p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone, // no reminders at night
  });
  if (error?.code === "P0401") {
    // signed out from another device: say so now, instead of alerts that look on and never come
    await createClient().auth.signOut({ scope: "local" });
    await sub.unsubscribe();
    location.reload();
  }
  if (error) throw error;
}

// ---- the switch in Profile: how it really is on this device ----
export type AlertState = "on" | "off" | "blocked" | "guest" | null; // null: can't have alerts here
let state: AlertState = null;
export const getState = () => state;

const subscription = async () => (await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription()) ?? null;

export async function checkState(side: Side) {
  let next: AlertState = null;
  if (supported()) {
    if (Notification.permission === "denied") next = "blocked";
    else if (!(await signedIn())) next = "guest";
    else next = Notification.permission === "granted" && !isOff(side) && (await subscription()) ? "on" : "off";
  }
  if (next === state) return;
  state = next;
  listeners.forEach((l) => l());
}

export async function turnOff(side: Side) {
  localStorage.setItem(offKey(side), "1");
  saved = "";
  try {
    const sub = await subscription();
    if (sub) {
      const { data: stillUsed, error } = await createClient().rpc("drop_push", { p_endpoint: sub.endpoint, p_side: side });
      if (error || !stillUsed) await sub.unsubscribe(); // the other side signs up again on its next opening
    }
  } catch (e) {
    console.error("alerts", e);
  }
  await checkState(side);
}

// the tap: the phone shows its own "Allow notifications?"
export async function turnOn(side: Side) {
  localStorage.removeItem(offKey(side));
  try {
    if ((await Notification.requestPermission()) === "granted") {
      await signUp(side);
      saved = `${side} ${await signedIn()}`;
    }
  } catch (e) {
    console.error("alerts", e); // tried again the next time the app opens (keepOn)
  }
  notNow(side);
  await checkState(side);
}

// each time the app opens: keep this phone signed up, or signed off once
// nobody is signed in on it
let saved = "";
export async function keepOn(side: Side) {
  if (!supported() || Notification.permission !== "granted" || isOff(side)) return;
  const now = `${side} ${await signedIn()}`;
  if (now === saved) return;
  const before = saved;
  saved = now;
  try {
    if (now.endsWith(" null")) await (await subscription())?.unsubscribe();
    else await signUp(side);
  } catch (e) {
    console.error("alerts", e);
    saved = before; // the next page tries again
  }
  await checkState(side);
}

// takes shown notifications away once they've been seen: the ones about the
// page on screen, or all of this side's when nothing is waiting any more.
// Never while the app is minimized. `keep`: a page whose own alerts stay until
// it's opened, even when all the others go.
export async function clearSeen(side: Side, all: boolean, keep?: string) {
  if (!supported() || document.visibilityState !== "visible") return;
  const worker = await navigator.serviceWorker.getRegistration("/");
  for (const n of (await worker?.getNotifications()) ?? []) {
    const { side: whose, url } = (n.data ?? {}) as { side?: Side; url?: string };
    if (whose !== side) continue;
    const path = url && new URL(url, location.origin).pathname;
    // an alert about one of that page's items (/shopper/requests/...) goes with the page
    const kept = !!keep && (path === keep || path?.startsWith(`${keep}/`));
    if ((all && !kept) || path === location.pathname || (kept && location.pathname === keep)) n.close();
  }
}
