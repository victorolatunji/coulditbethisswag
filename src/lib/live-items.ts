"use client";

import { useEffect, useSyncExternalStore } from "react";
import { toItem, type Item } from "@/lib/items";
import { createClient } from "@/lib/supabase/client";

// Published items for the search pop-ups. Loaded once when search opens,
// shared by both, and refreshed if it's been a few minutes.

const FRESH_MS = 5 * 60_000;
type Store = { items: Item[]; state: "loading" | "ready" | "failed" };
const START: Store = { items: [], state: "loading" };

let store = START;
let loadedAt = 0;
let loading = false;
const listeners = new Set<() => void>();

function set(next: Store) {
  store = next;
  listeners.forEach((l) => l());
}

async function load() {
  if (loading || Date.now() - loadedAt < FRESH_MS) return;
  loading = true;
  const { data, error } = await createClient()
    .from("items")
    .select("*")
    .eq("state", "published")
    .order("published_at", { ascending: false })
    .limit(500);
  loading = false;
  if (error) return set({ ...store, state: store.items.length ? "ready" : "failed" });
  loadedAt = Date.now();
  set({ items: data.map(toItem), state: "ready" });
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useLiveItems(open: boolean) {
  useEffect(() => {
    if (open) load();
  }, [open]);
  return useSyncExternalStore(subscribe, () => store, () => START);
}
