import "server-only";
import { cache } from "react";
import { getUserId } from "@/lib/deals";
import { createClient } from "@/lib/supabase/server";

// Strikes, given by our team, for clients and shoppers alike: 2 pause them for
// 30 days, 3 suspend them (see the strikes_both_ways migration).

export type StrikeSide = "client" | "shopper";
export type MyStrike = { id: string; reason: string; status: "active" | "removed" | "expired"; appeal: "open" | "kept" | "removed" | null };
export type MyStrikes = { count: number; pausedUntil: string | null; suspended: boolean; list: MyStrike[] };

const SHOW_ENDED = 30 * 864e5; // a removed strike stays in sight this long

// my own on one side, newest first (null when signed out)
export const getMyStrikes = cache(async (side: StrikeSide): Promise<MyStrikes | null> => {
  const me = await getUserId();
  if (!me) return null;
  const supabase = await createClient();
  const [{ data: rows }, { data: limits }] = await Promise.all([
    supabase.from("strikes").select("id, reason, status, appeal_status, ended_at").eq("user_id", me).eq("side", side).order("created_at", { ascending: false }),
    side === "client"
      ? supabase.from("client_limits").select("strikes, paused_until, suspended").eq("user_id", me).maybeSingle()
      : supabase.from("shoppers").select("strikes, paused_until, suspended").eq("id", me).maybeSingle(),
  ]);
  const until = limits?.paused_until as string | null | undefined;
  return {
    count: limits?.strikes ?? 0,
    pausedUntil: until && Date.parse(until) > Date.now() ? until : null,
    suspended: !!limits?.suspended,
    list: (rows ?? [])
      .filter((s) => s.status === "active" || Date.now() - Date.parse(s.ended_at) < SHOW_ENDED)
      .map((s) => ({ id: s.id, reason: s.reason, status: s.status, appeal: s.appeal_status ?? null })),
  };
});
