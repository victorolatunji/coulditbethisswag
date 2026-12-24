import "server-only";
import { cacheLife } from "next/cache";
import { connection } from "next/server";
import { cache } from "react";
import type { HeatEntry } from "@/components/ui/HeatChart";
import { toItem, type Item } from "@/lib/items";
import { getItems } from "@/lib/items-server";
import { createPublicClient, PUBLIC_LIFE } from "@/lib/supabase/public";
import { createClient } from "@/lib/supabase/server";

// The weekly Heat Chart. The database makes it every Monday from real
// views, saves and requests (supabase/migrations/..._heat_views.sql).

type HeatRow = { item_id: string; rank: number; pinned: boolean; last_week: number | null; peak: number; weeks: number };

// this week's ranks, remembered for a moment (the same for everyone)
async function heatNow(): Promise<HeatRow[]> {
  "use cache";
  cacheLife(PUBLIC_LIFE);
  const { data, error } = await createPublicClient().rpc("heat_now");
  if (error) throw new Error(error.message);
  return data ?? [];
}

// `chart`: the ranked items. `picks`: ticked "Show on Heat", not ranked.
export const getHeat = cache(async (): Promise<{ chart: HeatEntry[]; picks: Item[] }> => {
  await connection();
  const [items, rows] = await Promise.all([getItems(), heatNow().catch(() => [])]);
  const byId = new Map(items.map((i) => [i.id, i]));
  const chart: HeatEntry[] = [];
  for (const r of rows) {
    const item = byId.get(r.item_id);
    if (item) chart.push({ item, rank: r.rank, pinned: r.pinned, lastWeek: r.last_week, peak: r.peak, weeks: r.weeks });
  }
  const ranked = new Set(chart.map((e) => e.item.id));
  return { chart, picks: items.filter((i) => i.onHeat && !ranked.has(i.id)) };
});

// What an admin set for an item: "auto", "pick", "hidden", or its pinned place
export type HeatSetting = "auto" | "pick" | "hidden" | `${number}`;
export type AdminHeatRow = { item: Item; rank: number | null; setting: HeatSetting; requests: number; saves: number; views: number };

// every published item, the chart first, then the busiest
export async function getAdminHeat(): Promise<{ rows: AdminHeatRow[]; failed: boolean }> {
  const supabase = await createClient();
  const [items, now, activity] = await Promise.all([
    supabase.from("items").select("*").eq("state", "published").order("published_at", { ascending: false }).limit(500),
    supabase.rpc("heat_now"),
    supabase.rpc("heat_activity"),
  ]);
  const ranks = new Map<string, number>((now.data ?? []).map((r: { item_id: string; rank: number }) => [r.item_id, r.rank]));
  type Counts = { item_id: string; requests: number; saves: number; views: number };
  const counts = new Map<string, Counts>((activity.data ?? []).map((c: Counts) => [c.item_id, c]));
  const rows = (items.data ?? []).map((r): AdminHeatRow => {
    const c = counts.get(r.id);
    return {
      item: toItem(r),
      rank: ranks.get(r.id) ?? null,
      setting: r.heat_hidden ? "hidden" : r.heat_pin ? `${r.heat_pin as number}` : r.on_heat ? "pick" : "auto",
      requests: c?.requests ?? 0,
      saves: c?.saves ?? 0,
      views: c?.views ?? 0,
    };
  });
  const busy = (r: AdminHeatRow) => r.requests * 5 + r.saves * 2 + r.views; // same points as the database
  rows.sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99) || busy(b) - busy(a));
  return { rows, failed: !!(items.error || now.error || activity.error) };
}

export type ViewWeek = { week: string; views: number; rank: number | null };

// one item's views, week by week, newest first
export async function getItemWeeks(id: string): Promise<{ item: Item | null; weeks: ViewWeek[]; failed: boolean }> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { item: null, weeks: [], failed: false };
  const supabase = await createClient();
  const [item, weeks] = await Promise.all([
    supabase.from("items").select("*").eq("id", id).maybeSingle(),
    supabase.rpc("item_view_weeks", { p_item: id }),
  ]);
  return { item: item.data ? toItem(item.data) : null, weeks: weeks.data ?? [], failed: !!(item.error || weeks.error) };
}
