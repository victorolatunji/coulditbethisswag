import "server-only";
import { cacheLife } from "next/cache";
import { connection } from "next/server";
import { cache } from "react";
import { getUserId } from "@/lib/deals";
import { toItem, type Item } from "@/lib/items";
import { createPublicClient, PUBLIC_LIFE } from "@/lib/supabase/public";
import { createClient } from "@/lib/supabase/server";

// Published items, wishlists and saved searches, read on the server.
// (Admins can also read drafts, so every read here asks for published.)

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// Remembered for a moment and shared by everyone: published items are the
// same for all. A failed read throws, so a hiccup is never remembered.
async function publishedItems(): Promise<Item[]> {
  "use cache";
  cacheLife(PUBLIC_LIFE);
  const { data, error } = await createPublicClient()
    .from("items")
    .select("*")
    .eq("state", "published")
    .order("published_at", { ascending: false })
    .limit(500);
  if (error) throw new Error(error.message);
  return data.map(toItem);
}

async function publishedItem(id: string): Promise<Item | null> {
  "use cache";
  cacheLife(PUBLIC_LIFE);
  const { data, error } = await createPublicClient().from("items").select("*").eq("id", id).eq("state", "published").maybeSingle();
  if (error) throw new Error(error.message);
  return data ? toItem(data) : null;
}

// every published item, newest first
export const getItems = cache(async (): Promise<Item[]> => {
  await connection(); // read on a real visit, never while the site is built
  return publishedItems().catch(() => []);
});

// one item, or null if there is none. A failed read throws: "gone" would be wrong.
export const getItem = cache(async (id: string): Promise<Item | null> => {
  if (!UUID.test(id)) return null;
  await connection();
  return publishedItem(id);
});

export async function getItemsById(ids: (string | null)[]) {
  const wanted = [...new Set(ids)].filter((id): id is string => !!id && UUID.test(id));
  if (!wanted.length) return new Map<string, Item>();
  const supabase = await createClient();
  const { data } = await supabase.from("items").select("*").in("id", wanted).eq("state", "published");
  return new Map((data ?? []).map((r) => [r.id as string, toItem(r)]));
}

// what the signed-in person saved, newest first (empty when signed out)
export const getMyWishlist = cache(async (): Promise<Item[]> => {
  const me = await getUserId();
  if (!me) return [];
  const supabase = await createClient();
  const { data } = await supabase.from("wishlist").select("item_id").eq("user_id", me).order("created_at", { ascending: false }).limit(200);
  const ids = (data ?? []).map((w) => w.item_id as string);
  const items = await getItemsById(ids);
  return ids.map((id) => items.get(id)).filter((i) => i !== undefined);
});

// items you've already requested and are still waiting on (not cancelled or
// finished). Finished ones leave the wishlist by themselves (a database trigger).
export const getMyRequestedItemIds = cache(async (): Promise<Set<string>> => {
  const me = await getUserId();
  if (!me) return new Set();
  const supabase = await createClient();
  const { data } = await supabase
    .from("requests")
    .select("product_id")
    .eq("client_id", me)
    .not("product_id", "is", null)
    .not("status", "in", "(cancelled,closed,declined)")
    .limit(200);
  return new Set((data ?? []).map((r) => r.product_id as string));
});

export type SavedSearch = { id: string; query: string };

export const getMySearches = cache(async (): Promise<SavedSearch[]> => {
  const me = await getUserId();
  if (!me) return [];
  const supabase = await createClient();
  const { data } = await supabase.from("saved_searches").select("id, query").eq("user_id", me).order("created_at", { ascending: false }).limit(50);
  return (data ?? []) as SavedSearch[];
});

// the secret part of your wishlist link, or null when you're not sharing
export const getMyWishlistToken = cache(async (): Promise<string | null> => {
  const me = await getUserId();
  if (!me) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("wishlist_shares").select("token").eq("user_id", me).maybeSingle();
  return (data?.token as string | undefined) ?? null;
});

export type SharedWishlist = { name: string | null; items: Item[] };

// Someone's shared wishlist, or null if there's no such link (any more).
// Never remembered between visits, so Stop sharing works at once. A failed
// read throws: "gone" would be wrong.
export const getSharedWishlist = cache(async (token: string): Promise<SharedWishlist | null> => {
  if (!UUID.test(token)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("shared_wishlist", { p_token: token }).maybeSingle<{ first_name: string | null; item_ids: string[] }>();
  if (error) throw new Error(error.message);
  if (!data) return null;
  if (!data.item_ids.length) return { name: data.first_name, items: [] };
  const { data: rows, error: failed } = await supabase.from("items").select("*").in("id", data.item_ids).eq("state", "published");
  if (failed) throw new Error(failed.message);
  const items = new Map(rows.map((r) => [r.id as string, toItem(r)]));
  return { name: data.first_name, items: data.item_ids.map((id) => items.get(id)).filter((i) => i !== undefined) };
});
