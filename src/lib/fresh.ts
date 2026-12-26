"use client";

import { useEffect, useEffectEvent } from "react";
import { createClient } from "@/lib/supabase/client";

// Coming back to the app. A phone freezes a home screen app when you leave
// it: the page stays as it was and the live connection can die quietly.

const BEAT = 5_000;
const FROZEN = 15_000; // no beat for this long: the phone had us frozen

// Runs `run` each time the app is back on screen or back online, with how
// long it was away. Phones don't always say so, so a gap in time counts too.
export function useComingBack(run: (away: number) => void) {
  const onBack = useEffectEvent(run);
  useEffect(() => {
    let left = document.visibilityState === "hidden" ? Date.now() : 0;
    let beat = Date.now();
    let last = 0;
    const leave = () => {
      left ||= Date.now();
    };
    const back = () => {
      if (document.visibilityState === "hidden" || !navigator.onLine) return;
      const now = Date.now();
      const away = Math.max(left ? now - left : 0, now - beat - BEAT, 0);
      left = 0;
      beat = now;
      if (now - last < 1000 && away < 1000) return; // the same return, said twice
      last = now;
      onBack(away);
    };
    const onChange = () => (document.visibilityState === "hidden" ? leave() : back());
    const timer = setInterval(() => {
      if (document.visibilityState === "hidden" || !navigator.onLine) return;
      if (Date.now() - beat > FROZEN) back();
      beat = Date.now();
    }, BEAT);
    document.addEventListener("visibilitychange", onChange);
    window.addEventListener("pageshow", back);
    window.addEventListener("focus", back);
    window.addEventListener("offline", leave);
    window.addEventListener("online", back);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onChange);
      window.removeEventListener("pageshow", back);
      window.removeEventListener("focus", back);
      window.removeEventListener("offline", leave);
      window.removeEventListener("online", back);
    };
  }, []);
}

// Is the live connection still there? Ask, and if there's no answer, the
// second ask makes Supabase connect again and rejoin everything.
let asking: ReturnType<typeof setTimeout> | undefined;
export function wakeLive() {
  const { realtime } = createClient();
  if (!realtime.pendingHeartbeatRef) realtime.sendHeartbeat();
  clearTimeout(asking);
  asking = setTimeout(() => realtime.pendingHeartbeatRef && realtime.sendHeartbeat(), 4000);
}

// ---- new versions of the app
// Loading a page's news when a newer version is live, or with no connection,
// makes the browser open the whole page again, and anything typed is gone.
// So ask for the version first.

const TEXT = "input:not([type=file], [type=checkbox], [type=radio]), textarea";
const touched = new Set<Element>(); // fields and forms someone has used

export function watchForms() {
  const onInput = (e: Event) => e.target instanceof Element && touched.add(e.target);
  // a choice or a photo in a form (its Send button doesn't count)
  const onClick = (e: Event) => {
    const el = e.target instanceof Element ? e.target.closest("button, label, input, select") : null;
    if (!el || el.matches(`[type=submit], ${TEXT}`)) return;
    if (el.closest("form")) touched.add(el.closest("form")!);
    else if (el.matches("[type=file]")) touched.add(el);
  };
  document.addEventListener("input", onInput, true);
  document.addEventListener("click", onClick, true);
  return () => {
    document.removeEventListener("input", onInput, true);
    document.removeEventListener("click", onClick, true);
  };
}

// typing, a pop-up open, signing in, or a form begun
function busy() {
  const shown = (el: Element) => el.getClientRects().length > 0;
  if (/^\/(login|auth|reset-password)(\/|$)/.test(location.pathname)) return true;
  if (document.activeElement?.matches("input, textarea, select")) return true;
  if ([...document.querySelectorAll("[role=dialog]:not(.pop)")].some(shown)) return true;
  for (const el of touched) {
    if (!el.isConnected) touched.delete(el);
    else if (shown(el) && !(el.matches(TEXT) && !(el as HTMLInputElement).value.trim())) return true;
  }
  return false;
}

const AGAIN = [2000, 5000, 15_000]; // a phone's connection can take a moment
let running = false;

// Loads the page's news in place (`refresh` is the router's). With a newer
// version live, it opens that instead, but never while someone is busy: then
// it waits for the next time.
export async function freshen(refresh: () => void, tries = 0) {
  // Stripe's form is open: what's typed there is out of our sight, and even
  // its keyboard looks like leaving the app. Nothing here is worth losing it.
  if (running || document.querySelector("stripe-connect-account-onboarding")) return;
  running = true;
  let version: string | null = null;
  try {
    const res = await fetch("/api/version", { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (res.ok) version = ((await res.json()) as { version: string }).version;
  } catch {}
  running = false;
  if (version === null) {
    if (tries < AGAIN.length) setTimeout(() => freshen(refresh, tries + 1), AGAIN[tries]);
  } else if (version === process.env.APP_VERSION) refresh();
  else if (!busy()) location.reload();
}
