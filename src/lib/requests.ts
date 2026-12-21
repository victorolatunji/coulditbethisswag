import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { CONDITIONS, getUserId, money } from "@/lib/deals";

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
};

export type Quote = {
  id: string;
  shopper: ShopperCard | null;
  itemPrice: number;
  fee: number;
  shipping: number;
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
  status: "open" | "quoted" | "accepted" | "cancelled" | "closed";
  createdAt: string;
  details: string; // "Supreme · M · Brand new"
  toShopper: string | null; // the chosen shopper's name, or null for any shopper
  productId: string | null; // the piece in the app it was started from, if any
  acceptedFrom: string | null; // the shopper whose quote was accepted
  quotes: Quote[]; // waiting quotes cheapest first, then expired, then withdrawn
  deal: { id: string; status: "active" | "completed" | "cancelled" | "refunded"; endReason: string | null; endedAt: string | null } | null; // once a quote is accepted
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
  return [r.brand, r.size, r.condition && r.condition !== "any" ? CONDITIONS[r.condition] : null]
    .filter(Boolean)
    .join(" · ");
}

async function shopperCards(supabase: Awaited<ReturnType<typeof createClient>>, ids: string[]) {
  if (!ids.length) return new Map<string, ShopperCard>();
  const { data } = await supabase.from("shoppers").select("*").in("id", ids);
  return new Map((data ?? []).map((s) => [s.id as string, toCard(s)]));
}

// the shoppers a client can send a request to: vetted first, then by rating
export async function getVettedShoppers() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("shoppers")
    .select("*")
    .order("vetted", { ascending: false })
    .order("rating_avg", { ascending: false, nullsFirst: false });
  return (data ?? []).map(toCard);
}

// how the client's quotes are ordered: waiting, then expired, then withdrawn
const ORDER: Record<string, number> = { pending: 0, expired: 1, withdrawn: 2 };

// Orders: my requests with their quotes (null when signed out)
export async function getMyRequests(): Promise<MyRequest[] | null> {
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
  const [cards, { data: deals }] = await Promise.all([
    shopperCards(supabase, [...shopperIds]),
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
      details: requestDetails(r),
      toShopper: r.shopper_id ? (cards.get(r.shopper_id)?.name ?? "A shopper") : null,
      productId: r.product_id ?? null,
      acceptedFrom: (() => {
        const a = ((r.quotes ?? []) as Row[]).find((q) => q.status === "accepted");
        return a ? (cards.get(a.shopper_id)?.name ?? "A shopper") : null;
      })(),
      quotes,
      deal: (() => {
        const d = deals?.find((d) => d.request_id === r.id);
        return d ? { id: d.id, status: d.status, endReason: d.end_reason ?? null, endedAt: d.closed_at ?? null } : null;
      })(),
    };
  });
}

// ------------------------------------------------------------------
// Shoppers
// ------------------------------------------------------------------

// the signed-in person's shopper card, if they are one
export const getMyShopper = cache(async () => {
  const me = await getUserId();
  if (!me) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("shoppers").select("*").eq("id", me).maybeSingle();
  return data
    ? {
        ...toCard(data),
        bio: (data.bio as string | null) ?? "",
        worlds: (data.worlds as string[] | null) ?? [],
        replyTime: (data.reply_time as string | null) ?? "",
        since: data.shopping_since ? String(data.shopping_since) : "",
        portfolio: (data.portfolio as string[] | null) ?? [],
        applied: !!data.vetting_applied_at,
        strikes: (data.strikes as number | null) ?? 0,
        paused: !!data.quoting_paused,
        suspended: !!data.suspended,
      }
    : null;
});

// a shopper's public profile, by handle (null if there isn't one)
export async function getPublicShopper(handle: string) {
  if (!/^[a-z0-9_]{2,30}$/.test(handle)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("shoppers").select("*").eq("handle", handle).maybeSingle();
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
  productId: string | null; // the piece in the app it was started from
  myQuote: Quote | null;
};

function toOpenRequest(r: Row, me: string, myQuote: Row | undefined): OpenRequest {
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
    productId: r.product_id ?? null,
    myQuote: myQuote ? toQuote(myQuote, null) : null,
  };
}

// dashboard: open requests I can quote on, and my quotes
export async function getShopperDashboard() {
  const me = await getUserId();
  if (!me) return null;
  const supabase = await createClient();

  const [{ data: requests }, { data: quotes }] = await Promise.all([
    supabase
      .from("requests")
      .select("*")
      .in("status", ["open", "quoted"])
      .neq("client_id", me)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("quotes").select("*, requests(title), deals(id)").eq("shopper_id", me).order("updated_at", { ascending: false }).limit(200),
  ]);

  const mine = new Map((quotes ?? []).map((q) => [q.request_id as string, q]));
  return {
    requests: (requests ?? []).map((r) => toOpenRequest(r, me, mine.get(r.id))),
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
  if (!r) return null;

  // the photos, as short-lived private links
  let photos: string[] = [];
  if (r.photos?.length) {
    const { data } = await supabase.storage.from("request-photos").createSignedUrls(r.photos, 3600);
    photos = (data ?? []).map((d) => d.signedUrl).filter(Boolean) as string[];
  }

  return {
    ...toOpenRequest(r, me, q ?? undefined),
    status: r.status as string,
    notes: (r.notes as string | null) ?? null,
    links: (r.links as string[] | null) ?? [],
    photos,
  };
}

// A made-up request with two waiting quotes from two shoppers, shown on
// Orders while the demo setting (ADMIN_DEMO=1) is on, to try comparing and
// accepting. Accepting it saves nothing.
export function sampleRequest(): MyRequest {
  const now = Date.now();
  const quote = (id: string, shopper: ShopperCard, itemPrice: number, fee: number, shipping: number, note: string): Quote => ({
    id,
    shopper,
    itemPrice,
    fee,
    shipping,
    total: itemPrice + fee + shipping,
    currency: "GBP",
    totalLabel: money(itemPrice + fee + shipping, "GBP"),
    note,
    status: "pending",
    expiresAt: new Date(now + 30 * 3600_000).toISOString(),
    updated: false,
  });
  return {
    id: "demo-request",
    title: 'Jordan 4 Retro "Black Cat", UK 9 (sample)',
    status: "quoted",
    createdAt: new Date(now - 5 * 3600_000).toISOString(),
    details: "Air Jordan · UK 9 · Brand new",
    toShopper: null,
    productId: "1",
    acceptedFrom: null,
    quotes: [
      quote("demo-quote-1", { id: "demo-s1", handle: "mika", name: "Mika Tanaka", city: "Tokyo", photo: null, rating: 4.9, ratings: 132, finds: 148, vetted: true }, 330, 45, 25, "Deadstock pair in Tokyo. Can buy today."),
      quote("demo-quote-2", { id: "demo-s2", handle: "sami", name: "Sami Haddad", city: "Dubai", photo: null, rating: 4.7, ratings: 5, finds: 6, vetted: false }, 310, 40, 35, "Found one, checking the box and receipt."),
    ],
    deal: null,
  };
}
