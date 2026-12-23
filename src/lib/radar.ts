import "server-only";
import type { Item } from "@/lib/items";
import { getItems } from "@/lib/items-server";
import { takeTurns } from "@/lib/turns";
import { createClient } from "@/lib/supabase/server";

const SPOTS = 8;
const LEADERS = 5; // the most spots activity can take, so the others always get a turn

// On the radar: items people really want lead the row (the database decides,
// see supabase/migrations/..._radar.sql), and the rest take turns.
// "Show on Home" says which items take part; if none are ticked, all do.
export async function getRadar(): Promise<Item[]> {
  const supabase = await createClient();
  const [items, { data }] = await Promise.all([getItems(), supabase.rpc("radar_now")]);
  const ticked = items.filter((i) => i.onHome);
  const pool = ticked.length ? ticked : items;
  const byId = new Map(pool.map((i) => [i.id, i]));
  const leaders = ((data ?? []) as { item_id: string }[])
    .map((r) => byId.get(r.item_id))
    .filter((i) => i !== undefined)
    .slice(0, LEADERS);
  const rest = pool.filter((i) => !leaders.includes(i));
  return [...leaders, ...takeTurns(rest, SPOTS - leaders.length, Date.now())];
}
