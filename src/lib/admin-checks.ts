import "server-only";
import { cache } from "react";
import { requestDetails } from "@/lib/requests";
import type { StrikeSide } from "@/lib/strikes";
import { createClient } from "@/lib/supabase/server";

// Reading for our team: requests to check before shoppers see them, the word
// list behind that, and everyone's strikes. The database only lets admins
// read these.

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Db = Awaited<ReturnType<typeof createClient>>;

async function clientNames(supabase: Db, ids: string[]) {
  const { data } = ids.length ? await supabase.from("profiles").select("id, display_name").in("id", [...new Set(ids)]) : { data: [] as Row[] };
  const map = new Map((data ?? []).map((p) => [p.id as string, (p.display_name as string) || "Client"]));
  return (id: string) => map.get(id) ?? "Client";
}
async function shopperNames(supabase: Db, ids: string[]) {
  const { data } = ids.length ? await supabase.from("shoppers").select("id, name").in("id", [...new Set(ids)]) : { data: [] as Row[] };
  const map = new Map((data ?? []).map((p) => [p.id as string, p.name as string]));
  return (id: string) => map.get(id) ?? "Shopper";
}

export type Wording = { title: string; brand: string | null; notes: string | null; link: string | null };
export type RequestToCheck = {
  id: string;
  title: string;
  client: string;
  clientId: string;
  details: string;
  notes: string | null;
  link: string | null;
  photos: string[]; // short-lived links
  words: string[];
  asked: boolean; // we stopped it, and the client asked our team
  before: Wording[]; // what it said in earlier versions, oldest first
  live: boolean; // shoppers can see it: one of them told us about it
  dealId: string | null; // a quote on it was already accepted
  flags: { who: string; note: string | null }[];
  stoppedBefore: number; // stopped requests from this client in the last 30 days
  seen: string; // when it last changed: a later change needs another look
  at: string;
};

// Waiting for our team (oldest first), then live ones a shopper flagged
export const getRequestsToCheck = cache(async (): Promise<RequestToCheck[]> => {
  const supabase = await createClient();
  const [{ data: waiting }, { data: flags }] = await Promise.all([
    supabase.from("requests").select("*, request_reviews(words, asked, before)").eq("status", "review").order("created_at").limit(200),
    supabase.from("request_flags").select("request_id, shopper_id, note").eq("status", "open").order("created_at").limit(500),
  ]);
  const flagged = [...new Set((flags ?? []).map((f) => f.request_id as string))];
  const { data: live } = flagged.length
    ? await supabase.from("requests").select("*, deals(id), request_reviews(words, asked, before)").in("id", flagged).in("status", ["open", "quoted", "accepted"])
    : { data: [] as Row[] };
  const rows: Row[] = [...(waiting ?? []), ...(live ?? [])];
  if (!rows.length) return [];

  const month = new Date(Date.now() - 30 * 864e5).toISOString();
  const clients = [...new Set(rows.map((r) => r.client_id as string))];
  const [client, shopper, { data: stopped }] = await Promise.all([
    clientNames(supabase, clients),
    shopperNames(supabase, (flags ?? []).map((f) => f.shopper_id)),
    supabase.from("stopped_requests").select("client_id").in("client_id", clients).gt("created_at", month).limit(1000),
  ]);
  const one = (x: Row | Row[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;
  return Promise.all(
    rows.map(async (r) => {
      const review = one(r.request_reviews);
      const { data: links } = r.photos?.length ? await supabase.storage.from("request-photos").createSignedUrls(r.photos, 3600) : { data: [] };
      return {
        id: r.id,
        title: r.title,
        client: client(r.client_id),
        clientId: r.client_id,
        details: requestDetails(r),
        notes: r.notes ?? null,
        link: r.links?.[0] ?? null,
        photos: (links ?? []).flatMap((p) => (p.signedUrl ? [p.signedUrl] : [])),
        words: review?.words ?? [],
        asked: !!review?.asked,
        before: review?.before ?? [],
        live: r.status !== "review",
        dealId: one(r.deals)?.id ?? null,
        flags: (flags ?? []).filter((f) => f.request_id === r.id).map((f) => ({ who: shopper(f.shopper_id), note: f.note ?? null })),
        stoppedBefore: (stopped ?? []).filter((s) => s.client_id === r.client_id).length,
        seen: r.updated_at,
        at: r.created_at,
      };
    }),
  );
});

// Live ones that were flagged first and then reworded, newest first, until our
// team says they're fine. A flagged one is in the list above already.
export type Reworded = Wording & { id: string; clientId: string; client: string; before: Wording[]; at: string };
export async function getReworded(): Promise<Reworded[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("requests")
    .select("id, client_id, title, brand, notes, links, created_at, opened_at, request_reviews!inner(before, decision), request_flags(status)")
    .in("status", ["open", "quoted"])
    .is("request_reviews.decision", null)
    .neq("request_reviews.before", "[]")
    .order("created_at", { ascending: false })
    .limit(100);
  const rows = ((data ?? []) as Row[]).filter((r) => !r.request_flags?.some((f: Row) => f.status === "open"));
  const name = await clientNames(supabase, rows.map((r) => r.client_id));
  return rows.map((r) => ({
    id: r.id,
    clientId: r.client_id,
    client: name(r.client_id),
    title: r.title,
    brand: r.brand ?? null,
    notes: r.notes ?? null,
    link: r.links?.[0] ?? null,
    before: (Array.isArray(r.request_reviews) ? r.request_reviews[0] : r.request_reviews)?.before ?? [],
    at: r.opened_at ?? r.created_at,
  }));
}

// Requests we stopped, newest first, one line per client
export type Stopped = { clientId: string; client: string; n: number; titles: string[]; at: string };
export async function getStopped(): Promise<Stopped[]> {
  const supabase = await createClient();
  const month = new Date(Date.now() - 30 * 864e5).toISOString();
  const { data } = await supabase.from("stopped_requests").select("client_id, title, created_at").gt("created_at", month).order("id", { ascending: false }).limit(500);
  const rows = data ?? [];
  const name = await clientNames(supabase, rows.map((r) => r.client_id));
  const out = new Map<string, Stopped>();
  for (const r of rows) {
    const c: Stopped = out.get(r.client_id) ?? { clientId: r.client_id, client: name(r.client_id), n: 0, titles: [], at: r.created_at };
    c.n++;
    if (c.titles.length < 5 && !c.titles.includes(r.title)) c.titles.push(r.title);
    out.set(r.client_id, c);
  }
  return [...out.values()].sort((a, b) => b.n - a.n);
}

export type WordLevel = "copy" | "stop" | "check" | "fine";
export async function getWords(): Promise<{ phrase: string; level: WordLevel }[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("item_words").select("phrase, level").order("phrase").limit(1000);
  return data ?? [];
}

export type AdminStrike = {
  id: string;
  userId: string;
  side: StrikeSide;
  who: string;
  reason: string;
  fraud: boolean;
  status: "active" | "removed" | "expired";
  dealId: string | null;
  appeal: string | null;
  appealStatus: "open" | "kept" | "removed" | null;
  at: string;
};
export type Limited = { userId: string; side: StrikeSide; who: string; strikes: number; suspended: boolean; pausedUntil: string | null };

// Every strike, newest first, and who is paused or suspended because of them
export async function getStrikes(): Promise<{ strikes: AdminStrike[]; limited: Limited[] }> {
  const supabase = await createClient();
  const now = new Date().toISOString();
  const [{ data: rows }, { data: appeals }, { data: clients }, { data: shopperRows }] = await Promise.all([
    supabase.from("strikes").select("*").order("created_at", { ascending: false }).limit(200),
    supabase.from("strikes").select("*").eq("appeal_status", "open").order("created_at").limit(200),
    supabase.from("client_limits").select("user_id, strikes, paused_until, suspended").or(`suspended.eq.true,paused_until.gt.${now}`),
    supabase.rpc("admin_shoppers").select("id, strikes, paused_until, suspended").or(`suspended.eq.true,paused_until.gt.${now}`),
  ]);
  const shoppers = (shopperRows ?? []) as Row[];
  const all = [...new Map([...(appeals ?? []), ...(rows ?? [])].map((s) => [s.id as string, s as Row])).values()];
  const [client, shopper] = await Promise.all([
    clientNames(supabase, [...all.filter((s) => s.side === "client").map((s) => s.user_id), ...(clients ?? []).map((c) => c.user_id)]),
    shopperNames(supabase, [...all.filter((s) => s.side === "shopper").map((s) => s.user_id), ...shoppers.map((s) => s.id)]),
  ]);
  return {
    strikes: all.map((s) => ({
      id: s.id,
      userId: s.user_id,
      side: s.side,
      who: s.side === "shopper" ? shopper(s.user_id) : client(s.user_id),
      reason: s.reason,
      fraud: s.fraud,
      status: s.status,
      dealId: s.deal_id ?? null,
      appeal: s.appeal ?? null,
      appealStatus: s.appeal_status ?? null,
      at: s.created_at,
    })),
    limited: [
      ...(clients ?? []).map((c) => ({ userId: c.user_id, side: "client" as const, who: client(c.user_id), strikes: c.strikes, suspended: c.suspended, pausedUntil: c.paused_until })),
      ...shoppers.map((s) => ({ userId: s.id, side: "shopper" as const, who: shopper(s.id), strikes: s.strikes, suspended: s.suspended, pausedUntil: s.paused_until })),
    ].sort((a, b) => Number(b.suspended) - Number(a.suspended)),
  };
}

// the strikes that count now, for the Accounts list: by side and person
export type ActiveStrike = { id: string; reason: string; at: string; appealed: boolean };
export async function getActiveStrikes() {
  const supabase = await createClient();
  const { data } = await supabase.from("strikes").select("id, user_id, side, reason, created_at, appeal_status").eq("status", "active").order("created_at").limit(1000);
  const map = new Map<string, ActiveStrike[]>();
  for (const s of data ?? []) {
    const key = `${s.side}-${s.user_id}`;
    map.set(key, [...(map.get(key) ?? []), { id: s.id, reason: s.reason, at: s.created_at, appealed: s.appeal_status === "open" }]);
  }
  return (side: StrikeSide, userId: string) => map.get(`${side}-${userId}`) ?? [];
}

// who is suspended: they can't get another strike
export async function getSuspended() {
  const supabase = await createClient();
  const [{ data: clients }, { data: shoppers }] = await Promise.all([
    supabase.from("client_limits").select("user_id").eq("suspended", true).limit(1000),
    supabase.rpc("admin_shoppers").select("id, suspended").eq("suspended", true),
  ]);
  const ids = new Set([...(clients ?? []).map((c) => `client-${c.user_id}`), ...((shoppers ?? []) as Row[]).map((s) => `shopper-${s.id}`)]);
  return (side: StrikeSide, userId: string | null) => ids.has(`${side}-${userId}`);
}

// strikes per client, for the Accounts list
export async function getClientStrikes() {
  const supabase = await createClient();
  const { data } = await supabase.from("client_limits").select("user_id, strikes, suspended").or("strikes.gt.0,suspended.eq.true").limit(1000);
  return new Map((data ?? []).map((c) => [c.user_id as string, { strikes: c.strikes as number, suspended: !!c.suspended }]));
}
