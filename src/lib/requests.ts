import type { Parcel, Speed } from "@/lib/ship-prices";
import "server-only";
import { cacheLife } from "next/cache";
import { cache } from "react";
import { createPublicClient, PUBLIC_LIFE } from "@/lib/supabase/public";
import { createClient } from "@/lib/supabase/server";
import { CONDITIONS, getUserId, money } from "@/lib/deals";
import { getItemsById } from "@/lib/items-server";
import { kindLine, needByLine } from "@/lib/kinds";
import { TEST_SHOPPERS } from "@/lib/site";
import type { EditRequest, LastAnswers } from "@/app/request/RequestForm";

// Requests and quotes, read on the server. The database's rules decide
// what each person can see: clients their own requests and the quotes on
// them, vetted shoppers the open requests sent to them or to anyone.

export type ShopperCard = {
  id: string;
  handle: string;
  name: string;
  city: string;
  photo: string | null;
  rating: number | null;
  ratings: number;
  finds: number;
  vetted: boolean;
  worlds: string[];
  replyTime: string | null;
};

export type Quote = {
  id: string;
  shopper: ShopperCard | null;
  itemPrice: number;
  fee: number;
  shipping: number;
  parcel: Parcel | null; // the size it was priced for
  shipEstimate: number | null; // ours, when it was sent
  total: number;
  currency: string;
  totalLabel: string;
  note: string | null;
  status: "pending" | "accepted" | "declined" | "withdrawn" | "expired";
  expiresAt: string;
  updated: boolean; // the shopper changed or renewed it after sending
};

export type MyRequest = {
  id: string;
  title: string;
  status: "open" | "quoted" | "accepted" | "cancelled" | "closed" | "review" | "declined"; // review: our team looks first; declined: we can't source it
  createdAt: string;
  closesAt: string | null; // we asked "Still want this?": it closes then
  details: string; // "Supreme · M · Brand new"
  shipTo: string | null; // "Toronto, CA"
  speed: Speed;
  toShopper: string | null; // the chosen shopper's name, or null for any shopper
  turnedDown: boolean; // that shopper can't do it: open it to everyone, or cancel
  photo: string | null; // the picture of the item it was started from, if any
  acceptedFrom: string | null; // the shopper whose quote was accepted
  quotes: Quote[]; // waiting quotes cheapest first, then expired, then withdrawn
  deal: { id: string; status: "active" | "completed" | "cancelled" | "refunded"; stage: string; endReason: string | null; endedAt: string | null } | null; // once a quote is accepted
};

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function toCard(s: Row): ShopperCard {
  return {
    id: s.id,
    handle: s.handle,
    name: s.name,
    city: s.city,
    photo: s.photo_url ?? null,
    rating: s.rating_avg === null ? null : Number(s.rating_avg),
    ratings: s.rating_count ?? 0,
    finds: s.finds ?? 0,
    vetted: !!s.vetted,
    worlds: s.worlds ?? [],
    replyTime: s.reply_time ?? null,
  };
}

function toQuote(q: Row, shopper: ShopperCard | null): Quote {
  const itemPrice = Number(q.item_price);
  const fee = Number(q.shopper_fee);
  const shipping = Number(q.shipping);
  const total = itemPrice + fee + shipping;
  // a pending quote past its 48 hours counts as expired, even before the hourly check
  const expired = q.status === "pending" && new Date(q.expires_at).getTime() < Date.now();
  return {
    id: q.id,
    shopper,
    itemPrice,
    fee,
    shipping,
    parcel: q.parcel ?? null,
    shipEstimate: q.ship_estimate == null ? null : Number(q.ship_estimate),
    total,
    currency: q.currency,
    totalLabel: money(total, q.currency),
    note: q.note ?? null,
    status: expired ? "expired" : q.status,
    expiresAt: q.expires_at,
    // changed more than a minute after it was first sent
    updated: q.status === "pending" && new Date(q.updated_at).getTime() - new Date(q.created_at).getTime() > 60_000,
  };
}

export function requestDetails(r: Row) {
  return [kindLine(r.kind, r.fit), r.brand, r.size, r.condition && r.condition !== "any" ? CONDITIONS[r.condition] : null, needByLine(r.need_by), r.speed === "express" ? "Express shipping" : null]
    .filter(Boolean)
    .join(" · ");
}

// what anyone may read of a shopper; the rest is private (my_shopper_card)
const CARD = "id, handle, name, city, photo_url, rating_avg, rating_count, finds, vetted, worlds, reply_time";

async function shopperCards(supabase: Awaited<ReturnType<typeof createClient>>, ids: string[]) {
  if (!ids.length) return new Map<string, ShopperCard>();
  const { data } = await supabase.from("shoppers").select(CARD).in("id", ids);
  return new Map((data ?? []).map((s) => [s.id as string, toCard(s)]));
}

// The public cards, remembered for a moment and shared by everyone.
// A failed read throws, so a hiccup is never remembered.
async function publicCards(): Promise<ShopperCard[]> {
  "use cache";
  cacheLife(PUBLIC_LIFE);
  const { data, error } = await createPublicClient()
    .from("shoppers")
    .select(CARD)
    .eq("suspended", false)
    .order("vetted", { ascending: false })
    .order("rating_avg", { ascending: false, nullsFirst: false });
  if (error) throw new Error(error.message);
  return data.map(toCard);
}

// every shopper clients can pick: vetted first, then by rating
// Shopper lists in the main app. A signed-in shopper never sees themselves
// here: on the main app they're a client.
export async function getShoppers() {
  const me = await getUserId(); // (waits for a real visit too)
  const cards = await publicCards().catch(() => []);
  return cards.filter((s) => s.id !== me && (me || !TEST_SHOPPERS.includes(s.handle)));
}

// how the client's quotes are ordered: waiting, then expired, then withdrawn
const ORDER: Record<string, number> = { pending: 0, expired: 1, withdrawn: 2 };

// Orders: my requests with their quotes (null when signed out)
export const getMyRequests = cache(async (): Promise<MyRequest[] | null> => {
  const me = await getUserId();
  if (!me) return null;
  const supabase = await createClient();

  const { data: requests } = await supabase
    .from("requests")
    .select("*, quotes(*)")
    .eq("client_id", me)
    .order("created_at", { ascending: false })
    .limit(200);
  if (!requests?.length) return [];

  const shopperIds = new Set<string>();
  for (const r of requests) {
    if (r.shopper_id) shopperIds.add(r.shopper_id);
    for (const q of r.quotes ?? []) shopperIds.add(q.shopper_id);
  }
  const [cards, items, { data: deals }] = await Promise.all([
    shopperCards(supabase, [...shopperIds]),
    getItemsById(requests.map((r) => r.product_id)),
    supabase
      .from("deals")
      .select("*")
      .in(
        "request_id",
        requests.map((r) => r.id),
      ),
  ]);

  return requests.map((r) => {
    const quotes = ((r.quotes ?? []) as Row[])
      .map((q) => toQuote(q, cards.get(q.shopper_id) ?? null))
      .filter((q) => q.status === "pending" || q.status === "expired" || q.status === "withdrawn")
      .sort((a, b) => (a.status === b.status ? a.total - b.total : ORDER[a.status] - ORDER[b.status]));
    return {
      id: r.id,
      title: r.title,
      status: r.status,
      createdAt: r.created_at,
      closesAt: r.asked_at ? new Date(new Date(r.asked_at).getTime() + 7 * 864e5).toISOString() : null,
      details: requestDetails(r),
      shipTo: r.ship_to ?? null,
      speed: r.speed ?? "standard",
      toShopper: r.shopper_id ? (cards.get(r.shopper_id)?.name ?? "A shopper") : null,
      turnedDown: !!r.turned_down_at,
      photo: items.get(r.product_id)?.photos[0] ?? null,
      acceptedFrom: (() => {
        const a = ((r.quotes ?? []) as Row[]).find((q) => q.status === "accepted");
        return a ? (cards.get(a.shopper_id)?.name ?? "A shopper") : null;
      })(),
      quotes,
      deal: (() => {
        const d = deals?.find((d) => d.request_id === r.id);
        return d ? { id: d.id, status: d.status, stage: d.stage, endReason: d.end_reason ?? null, endedAt: d.closed_at ?? null } : null;
      })(),
    };
  });
});

// one of my requests that still waits for our team, to change it (null if not)
export async function getRequestToEdit(id: string): Promise<EditRequest | null> {
  const me = await getUserId();
  if (!me || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data: r } = await supabase.from("requests").select("*").eq("id", id).eq("client_id", me).eq("status", "review").maybeSingle();
  if (!r) return null;
  const item = (await getItemsById([r.product_id])).get(r.product_id) ?? null;
  return {
    id: r.id,
    item,
    piece: r.title,
    world: r.world ?? null,
    kind: r.kind ?? null,
    fit: r.fit ?? null,
    needBy: r.need_by ?? null,
    speed: r.speed ?? "standard",
    brand: r.brand ?? "",
    size: r.size ?? "",
    condition: CONDITIONS[r.condition] ?? "Any",
    budget: r.budget ?? "flexible",
    currency: r.currency,
    link: r.links?.[0] ?? "",
    notes: r.notes ?? "",
    city: r.ship_to ?? "",
    shopper: r.shopper_id ?? null,
    photos: r.photos ?? [],
  };
}

// the fit and city of my last request, to fill in the next one
export async function getLastAnswers(): Promise<LastAnswers> {
  const me = await getUserId();
  if (!me) return { fit: null, city: "" };
  const supabase = await createClient();
  // the newest few: not every piece has a fit
  const { data } = await supabase.from("requests").select("fit, ship_to").eq("client_id", me).order("created_at", { ascending: false }).limit(10);
  return { fit: data?.find((r) => r.fit)?.fit ?? null, city: data?.find((r) => r.ship_to)?.ship_to ?? "" };
}

// ------------------------------------------------------------------
// Shoppers
// ------------------------------------------------------------------

// the signed-in person's shopper card, if they are one
export const getMyShopper = cache(async () => {
  const me = await getUserId();
  if (!me) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("my_shopper_card").maybeSingle<Row>();
  return data
    ? {
        ...toCard(data),
        bio: (data.bio as string | null) ?? "",
        worlds: (data.worlds as string[] | null) ?? [],
        replyTime: (data.reply_time as string | null) ?? "",
        since: data.shopping_since ? String(data.shopping_since) : "",
        portfolio: (data.portfolio as string[] | null) ?? [],
        applied: !!data.vetting_applied_at,
        handleChosen: data.handle_chosen !== false, // false: still on the temporary one
        strikes: (data.strikes as number | null) ?? 0,
        paused: !!data.quoting_paused,
        pausedUntil: (data.paused_until as string | null) ?? null,
        suspended: !!data.suspended,
        setupStep: (data.setup_step as number | null) ?? null, // the first setup; null: done
      }
    : null;
});

// a shopper's public profile, by handle (null if there isn't one)
export const getPublicShopper = cache(async (handle: string) => {
  if (!/^[a-z0-9_]{2,30}$/.test(handle)) return null;
  if (TEST_SHOPPERS.includes(handle) && !(await getUserId())) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("shoppers").select(`${CARD}, bio, shopping_since, portfolio`).eq("handle", handle).eq("suspended", false).maybeSingle();
  if (!data) return null;
  return {
    ...toCard(data),
    bio: (data.bio as string | null) ?? "",
    worlds: (data.worlds as string[] | null) ?? [],
    replyTime: (data.reply_time as string | null) ?? null,
    since: (data.shopping_since as number | null) ?? null,
    portfolio: (data.portfolio as string[] | null) ?? [],
    isMe: data.id === (await getUserId()),
  };
});

// A shopper's ratings, newest first (up to 50): stars, feedback with contact
// details hidden, when, and the reviewer's first name. `dealId` comes back
// for admins only, so they can remove one.
export type Review = { dealId: string | null; stars: number; note: string | null; at: string; reviewer: string; mine: boolean };
export async function getShopperReviews(shopperId: string, limit = 50) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("shopper_reviews", { p_shopper: shopperId, p_limit: limit });
  const rows = (data ?? []) as Row[];
  return {
    total: (rows[0]?.total as number | undefined) ?? 0,
    reviews: rows.map(
      (r): Review => ({ dealId: r.deal_id ?? null, stars: r.stars, note: r.note ?? null, at: r.rated_at, reviewer: r.reviewer, mine: !!r.mine }),
    ),
  };
}

export type OpenRequest = {
  id: string;
  title: string;
  world: string | null;
  details: string;
  shipTo: string | null;
  budget: string | null;
  currency: string;
  createdAt: string;
  toMe: boolean; // sent to me personally (not to any vetted shopper)
  inMyWorlds: boolean; // in a world I shop in (or sent to me); these come first
  productId: string | null; // the item it was started from
  myQuote: Quote | null;
};

// still theirs to quote on: no quote yet, or one they withdrew
export const canQuote = (r: OpenRequest) => !r.myQuote || r.myQuote.status === "withdrawn";

function toOpenRequest(r: Row, me: string, myQuote: Row | undefined, myWorlds: string[] = []): OpenRequest {
  return {
    id: r.id,
    title: r.title,
    world: r.world ?? null,
    details: requestDetails(r),
    shipTo: r.ship_to ?? null,
    budget: r.budget ?? null,
    currency: r.currency,
    createdAt: r.created_at,
    toMe: r.shopper_id === me,
    // no worlds picked yet, or a request with no world: treat as mine
    inMyWorlds: r.shopper_id === me || !myWorlds.length || !r.world || myWorlds.includes(r.world),
    productId: r.product_id ?? null,
    myQuote: myQuote ? toQuote(myQuote, null) : null,
  };
}

// dashboard: open requests I can quote on, and my quotes
export async function getShopperDashboard() {
  const me = await getUserId();
  if (!me) return null;
  const supabase = await createClient();

  const [{ data: requests }, { data: quotes }, { data: shopper }] = await Promise.all([
    supabase
      .from("requests")
      .select("*, cleared_requests()")
      .is("cleared_requests", null) // not the ones I cleared
      .in("status", ["open", "quoted"])
      .neq("client_id", me)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("quotes").select("*, requests(title), deals(id)").eq("shopper_id", me).order("updated_at", { ascending: false }).limit(200),
    supabase.from("shoppers").select("worlds").eq("id", me).maybeSingle(),
  ]);
  const myWorlds = (shopper?.worlds as string[] | null) ?? [];

  const mine = new Map((quotes ?? []).map((q) => [q.request_id as string, q]));
  return {
    // sent to me first, then my worlds, then the rest (newest first in each)
    requests: (requests ?? [])
      .map((r) => toOpenRequest(r, me, mine.get(r.id), myWorlds))
      .sort((a, b) => Number(b.toMe) - Number(a.toMe) || Number(b.inMyWorlds) - Number(a.inMyWorlds)),
    quotes: (quotes ?? []).map((q) => ({
      ...toQuote(q, null),
      requestId: q.request_id as string,
      requestTitle: (q.requests?.title as string | undefined) ?? "Request closed",
      // the deal chat, once the client accepted this quote
      dealId: ((Array.isArray(q.deals) ? q.deals[0] : q.deals)?.id as string | undefined) ?? null,
    })),
  };
}

// one request, for a shopper to quote on (null if they can't see it)
export async function getRequestForShopper(id: string) {
  const me = await getUserId();
  if (!me || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const [{ data: r }, { data: q }] = await Promise.all([
    supabase.from("requests").select("*").eq("id", id).maybeSingle(),
    supabase.from("quotes").select("*").eq("request_id", id).eq("shopper_id", me).maybeSingle(),
  ]);
  // your own request never shows on the shopper side (you can't quote yourself)
  if (!r || r.client_id === me) return null;
  if (r.turned_down_at && r.shopper_id === me) return null; // I turned it down

  // the photos, as short-lived private links
  let photos: string[] = [];
  if (r.photos?.length) {
    const { data } = await supabase.storage.from("request-photos").createSignedUrls(r.photos, 3600);
    photos = (data ?? []).map((d) => d.signedUrl).filter(Boolean) as string[];
  }

  return {
    ...toOpenRequest(r, me, q ?? undefined),
    status: r.status as string,
    speed: (r.speed ?? "standard") as Speed,
    notes: (r.notes as string | null) ?? null,
    links: (r.links as string[] | null) ?? [],
    photos,
    itemPhoto: (await getItemsById([r.product_id])).get(r.product_id)?.photos[0] ?? null,
  };
}

// did this shopper already tell our team that a request isn't allowed?
export async function toldTeam(requestId: string) {
  const [supabase, me] = await Promise.all([createClient(), getUserId()]);
  const { data } = await supabase.from("request_flags").select("id").eq("request_id", requestId).eq("shopper_id", me ?? "").maybeSingle();
  return !!data;
}
