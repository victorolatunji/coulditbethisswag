"use client";

import { useSyncExternalStore } from "react";

// Adding the app to the phone's home screen. Clients and shoppers each get
// their own app (own icon, name and first page), so each side also remembers
// its own answer.
export type MainSide = "client" | "shopper";
export type Side = MainSide | "own"; // own: a side that brings its own menu
export type View = "ask" | "iphone" | "android" | "in-app";

// Android's own "Install?" box. layout.tsx keeps it here until it's needed.
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
declare global {
  interface Window {
    swagInstall?: InstallEvent | null;
  }
}

export const PAGES_FIRST = 4; // look around first: the pop-up waits for this many pages
const AGAIN_AFTER = 30 * 24 * 3600_000; // "Not now" keeps it away for 30 days

// private browsing can block storage; the pop-up then just stays away
function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return "added";
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}
const answerKey = (side: Side) => `swag-home-${side}`; // "added", or when they said not now
const pagesKey = (side: Side) => `swag-home-pages-${side}`;

export const pagesSeen = (side: Side) => Number(read(pagesKey(side)) ?? 0);
export const markAdded = (side: Side) => write(answerKey(side), "added");
const markNotNow = (side: Side) => write(answerKey(side), String(Date.now()));

// opened from the home screen already?
export const inHomeApp = () =>
  matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

// the same for components; false until the page has loaded
export const useInHomeApp = () => useSyncExternalStore(() => () => {}, inHomeApp, () => false);

// which steps this phone needs; null on computers
export function phoneKind(): "iphone" | "android" | null {
  const n = navigator;
  if (/iP(hone|ad|od)/.test(n.userAgent) || (n.platform === "MacIntel" && n.maxTouchPoints > 1)) return "iphone";
  return /Android/.test(n.userAgent) ? "android" : null;
}
// the small browser inside Instagram, TikTok and so on can't add anything
const insideOtherApp = () => /Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|Bytedance|Snapchat|Pinterest\/|Twitter/i.test(navigator.userAgent);

export const canAdd = () => phoneKind() !== null && !inHomeApp();

// ---- the pop-up: open or not, and on which page it was opened ----
let open: { view: View; at: string } | null = null;
const listeners = new Set<() => void>();
let closedAt = 0;
// the pop-up only just went away: give people a moment before the alerts one
export const justClosed = () => Date.now() - closedAt < 2 * 60_000;
function set(next: typeof open) {
  if (open && !next) closedAt = Date.now();
  open = next;
  listeners.forEach((l) => l());
}
export const getOpen = () => open;
export function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

// a shopper's first setup asks for the same things itself, so the pop-ups wait
let held = false;
export const holdAsks = (on: boolean) => {
  held = on;
};
export const asksHeld = () => held;

function mayAsk(side: Side) {
  if (held || open || !canAdd() || insideOtherApp()) return false;
  const answer = read(answerKey(side));
  return answer !== "added" && Date.now() - Number(answer ?? 0) > AGAIN_AFTER;
}

let lastPage = "";
export function countPage(side: Side, path: string) {
  if (path === lastPage) return;
  lastPage = path;
  write(pagesKey(side), String(Number(read(pagesKey(side)) ?? 0) + 1));
}

// after a few pages
export function askLater(side: Side, path: string) {
  if (pagesSeen(side) >= PAGES_FIRST) askNow(side, path);
}
// at a good moment, like a request just sent
export function askNow(side: Side, path: string) {
  if (mayAsk(side)) set({ view: "ask", at: path });
}

// "Add app": Android's own box when the browser offers one, else the steps
export async function addIt(side: Side, path: string) {
  const install = window.swagInstall;
  if (install && !insideOtherApp()) {
    window.swagInstall = null; // each one works once
    set(null);
    try {
      await install.prompt();
      if ((await install.userChoice).outcome === "accepted") markAdded(side);
      else markNotNow(side);
      return;
    } catch {} // it wouldn't open: show the steps
  }
  set({ view: insideOtherApp() ? "in-app" : (phoneKind() ?? "android"), at: path });
}

export function close(side: Side, added: boolean) {
  if (added) markAdded(side);
  else if (read(answerKey(side)) !== "added") markNotNow(side);
  set(null);
}
