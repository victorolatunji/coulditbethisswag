import "server-only";
import { cacheLife } from "next/cache";
import { connection } from "next/server";
import type { Item } from "@/lib/items";
import { getItems } from "@/lib/items-server";
import { takeTurns } from "@/lib/turns";
import { createPublicClient, PUBLIC_LIFE } from "@/lib/supabase/public";

const SPOTS = 8;
const LEADERS = 5; // the most spots activity can take, so the others always get a turn

// the items people want most, remembered for a moment (the same for everyone)
async function radarNow(): Promise<{ item_id: string }[]> {
  "use cache";
  cacheLife(PUBLIC_LIFE);
  const { data, error } = await createPublicClient().rpc("radar_now");
  if (error) throw new Error(error.message);
  return data ?? [];
}

// On the radar: items people really want lead the row (the database decides,
// see supabase/migrations/..._radar.sql), and the rest take turns.
// "Show on Home" says which items take part; if none are ticked, all do.
export async function getRadar(): Promise<Item[]> {
  await connection();
  const [items, wanted] = await Promise.all([getItems(), radarNow().catch(() => [])]);
  const ticked = items.filter((i) => i.onHome);
  const pool = ticked.length ? ticked : items;
  const byId = new Map(pool.map((i) => [i.id, i]));
  const leaders = wanted
    .map((r) => byId.get(r.item_id))
    .filter((i) => i !== undefined)
    .slice(0, LEADERS);
  const rest = pool.filter((i) => !leaders.includes(i));
  return [...leaders, ...takeTurns(rest, SPOTS - leaders.length, Date.now())];
}
