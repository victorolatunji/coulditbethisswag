import "server-only";
import { cache } from "react";
import { getUserId } from "@/lib/deals";
import { toItem, type Item } from "@/lib/items";
import { createClient } from "@/lib/supabase/server";

// Published items, wishlists and saved searches, read on the server.
// (Admins can also read drafts, so every read here asks for published.)

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// every published item, newest first
export const getItems = cache(async (): Promise<Item[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("items").select("*").eq("state", "published").order("published_at", { ascending: false }).limit(500);
  return (data ?? []).map(toItem);
});

export const getItem = cache(async (id: string): Promise<Item | null> => {
  if (!UUID.test(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("items").select("*").eq("id", id).eq("state", "published").maybeSingle();
  return data ? toItem(data) : null;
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
    .not("status", "in", "(cancelled,closed)")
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
