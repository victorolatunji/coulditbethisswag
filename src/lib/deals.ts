import { DEFAULT_CURRENCY } from "@/lib/catalog";
import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { fullName } from "@/lib/items";
import { STAGE_KEYS, type ChatMessage, type DealChat } from "@/lib/chats";
import { trackingUrl } from "@/lib/couriers";
import { kindLine, needByLine } from "@/lib/kinds";

// Reading deal chats from Supabase, on the server. The database's own
// rules make sure you only ever get deals you're on.

// the signed-in person's id, or null (asked once per page load)
export const getUserId = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return (data?.claims?.sub as string | undefined) ?? null;
});

export const CONDITIONS: Record<string, string> = {
  brand_new: "Brand new",
  like_new: "Like new",
  used: "Used",
  any: "Any",
};

export function money(n: number, currency: string) {
  return new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 2 }).format(n);
}

// the other person on a deal: the shopper's card, or the client's profile
async function otherPerson(supabase: Awaited<ReturnType<typeof createClient>>, me: string, deal: { client_id: string; shopper_id: string }) {
  if (deal.client_id === me) {
    const { data } = await supabase.from("shoppers").select("id, name, city, photo_url").eq("id", deal.shopper_id).maybeSingle();
    return { id: deal.shopper_id, name: data?.name ?? "Your shopper", city: data?.city ?? null, photo: data?.photo_url ?? null };
  }
  const { data } = await supabase.from("profiles").select("id, display_name, city, avatar_url").eq("id", deal.client_id).maybeSingle();
  return { id: deal.client_id, name: data?.display_name ?? "Your client", city: data?.city ?? null, photo: data?.avatar_url ?? null };
}

// a short status that matters more than the latest message, if any
function holdLabel(d: Record<string, unknown>) {
  if (d.payout_hold) return "On hold · Problem reported";
  if (d.escalated_at && !d.escalation_done_at) return "Paused · Our team is reviewing";
  if (d.cancel_requested_at) return "Paused · Cancel requested";
  return null;
}

type Picture = { src: string; cutOut: boolean };
type PictureRequest = { id: string; product_id: string | null; photos: string[] | null };

// each open order's picture, for the live order cards: our item's photo,
// or else the client's first photo (a short-lived private link)
async function orderPictures(supabase: Awaited<ReturnType<typeof createClient>>, requests: (PictureRequest | null)[]) {
  const pictures = new Map<string, Picture>();
  const reqs = requests.filter((r) => r !== null);
  const itemIds = reqs.map((r) => r.product_id).filter(Boolean) as string[];
  const { data: items } = itemIds.length
    ? await supabase.from("items").select("id, photos").in("id", itemIds).eq("state", "published")
    : { data: [] as { id: string; photos: string[] }[] };
  const own = reqs.filter((r) => !items?.some((i) => i.id === r.product_id && i.photos?.[0]) && r.photos?.[0]);
  const { data: signed } = own.length
    ? await supabase.storage.from("request-photos").createSignedUrls(own.map((r) => r.photos![0]), 3600)
    : { data: [] as { signedUrl: string }[] };
  for (const r of reqs) {
    const item = items?.find((i) => i.id === r.product_id)?.photos?.[0];
    const i = own.indexOf(r);
    const src = item ?? (i >= 0 ? signed?.[i]?.signedUrl : undefined);
    if (src) pictures.set(r.id, { src, cutOut: !!item });
  }
  return pictures;
}

// My open deal chats, with the latest message of each.
// `side`: the main app only shows deals where I'm the client, the shopper
// side only deals where I'm the shopper (one account can be both).
// `ended`: the finished, cancelled and refunded ones instead.
export async function getOpenChats(side: "client" | "shopper", ended = false) {
  const me = await getUserId();
  if (!me) return null;
  const supabase = await createClient();

  const { data: deals } = await supabase
    .from("deals")
    .select("*, request:requests(id, product_id, photos)")
    .filter("status", ended ? "neq" : "eq", "active")
    .eq(side === "client" ? "client_id" : "shopper_id", me)
    .order("created_at", { ascending: false });
  if (!deals?.length) return [];

  // everything else at once: each trip to the database takes time
  const [{ data: msgs }, { data: reads }, pictures, others] = await Promise.all([
    supabase
      .from("messages")
      .select("deal_id, sender_id, body, created_at")
      .in(
        "deal_id",
        deals.map((d) => d.id),
      )
      .order("created_at", { ascending: false })
      .limit(200),
    // what I've read: a chat is new when someone else wrote since then
    supabase.from("deal_reads").select("deal_id, read_at").eq("user_id", me),
    ended ? new Map<string, Picture>() : orderPictures(supabase, deals.map((d) => d.request as PictureRequest | null)),
    Promise.all(deals.map((d) => otherPerson(supabase, me, d))),
  ]);

  const chats = deals.map((d, i) => {
    const last = msgs?.find((m) => m.deal_id === d.id);
    // messages from the other side (or the app) since I last opened it, newest first
    const readAt = Date.parse(reads?.find((r) => r.deal_id === d.id)?.read_at ?? "1970-01-01");
    const fresh = ended ? [] : (msgs ?? []).filter((m) => m.deal_id === d.id && m.sender_id !== me && Date.parse(m.created_at) > readAt);
    return {
      id: d.id as string,
      title: d.title as string,
      other: others[i],
      last: last ? { body: last.body as string, at: last.created_at as string } : null,
      hold: ended ? null : holdLabel(d),
      stage: Math.max(0, STAGE_KEYS.indexOf(d.stage)),
      reviewing: !!d.reviewing,
      unread: fresh.length,
      newest: (fresh[0]?.body as string | undefined) ?? null,
      picture: pictures.get(d.request_id as string) ?? null,
      status: d.status as "active" | "completed" | "cancelled" | "refunded",
      role: (d.client_id === me ? "client" : "shopper") as "client" | "shopper",
      at: (last?.created_at ?? d.created_at) as string,
    };
  });
  // newest message first
  return chats.sort((a, b) => b.at.localeCompare(a.at));
}

// the piece's picture: from our items, or else the client's first photo
async function dealPicture(supabase: Awaited<ReturnType<typeof createClient>>, request: PictureRequest | null): Promise<DealChat["picture"]> {
  if (request?.product_id) {
    const { data: item } = await supabase.from("items").select("photos").eq("id", request.product_id).eq("state", "published").maybeSingle();
    if (item?.photos?.[0]) return { src: item.photos[0], cutOut: true };
  }
  if (request?.photos?.[0]) {
    const { data } = await supabase.storage.from("request-photos").createSignedUrl(request.photos[0], 3600);
    if (data?.signedUrl) return { src: data.signedUrl, cutOut: false };
  }
  return null;
}

// the address from the pay page, on one line
export type Address = Record<string, string | null>;
export function addressLine(a: Address) {
  const country = a.country === "GB" ? "UK" : a.country;
  return [a.name, a.line1, a.line2, a.city, [a.state, a.postal_code].filter(Boolean).join(" "), country, a.phone].filter(Boolean).join(", ");
}

// the full address while it's needed, else only the city and country
function delivery(a: Address, notShared: boolean): DealChat["details"][number] {
  if (a.waiting) {
    return { label: "Delivery", value: addressLine(a), note: a.waiting === "approved" ? "Full address once your receipt is approved." : "Full address once it's Checked." };
  }
  if (!a.line1) return { label: "Delivery", value: addressLine(a) };
  return { label: "Deliver to", value: addressLine(a), note: notShared ? "Only shared when it's ready to ship." : undefined };
}

// one deal chat, with its pinned summary and messages; null if not yours
export async function getDealChat(id: string): Promise<DealChat | null> {
  const me = await getUserId();
  if (!me || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();

  // the deal with its request and quote, and all that hangs off it, at once
  // (the database only hands over rows from a deal I'm on)
  const [{ data: deal }, { data: messages }, { data: rating }, { data: report }, { data: receipts }, { data: address }, { data: charged }, { data: buying }] = await Promise.all([
    supabase
      .from("deals")
      .select("*, request:requests(*), quote:quotes(item_price, shopper_fee, shipping, currency)") // all columns, so a missing newer column can't break the page
      .eq("id", id)
      .maybeSingle(),
    supabase.from("messages").select("id, sender_id, kind, body, created_at").eq("deal_id", id).order("id", { ascending: false }).limit(1000), // the newest ones; the chat sorts them
    supabase.from("ratings").select("deal_id").eq("deal_id", id).maybeSingle(),
    supabase.from("deal_reports").select("*").eq("deal_id", id).maybeSingle(),
    supabase.from("deal_receipts").select("status, note").eq("deal_id", id).eq("shopper_id", me).order("created_at", { ascending: false }).limit(1), // only the shopper's own
    supabase.rpc("deal_address", { p_deal: id }), // from the pay page; the database decides who sees it and when
    supabase.rpc("my_charge", { p_deal: id }), // only the client gets this
    supabase.from("deal_buyers").select("buyer").eq("deal_id", id).maybeSingle(), // only the shopper gets this
  ]);
  if (!deal || (deal.client_id !== me && deal.shopper_id !== me)) return null;
  const { request, quote } = deal;

  const [other, picture] = await Promise.all([otherPerson(supabase, me, deal), dealPicture(supabase, request)]);

  const details: { label: string; value: string }[] = [];
  if (request) {
    details.push({ label: "Piece", value: fullName({ brand: request.brand ?? "", name: request.title }) });
    const what = kindLine(request.kind, request.fit);
    if (what) details.push({ label: "Type", value: what });
    if (request.size) details.push({ label: "Size", value: request.size });
    details.push({ label: "Condition", value: CONDITIONS[request.condition] ?? request.condition });
  }
  if (quote) {
    const total = Number(quote.item_price) + Number(quote.shopper_fee) + Number(quote.shipping);
    details.push({ label: "Agreed quote", value: `${money(total, quote.currency)} incl. shipping` });
  }
  // the shopper sees where it's going, not the city in the client's profile
  if (deal.shopper_id === me) other.city = address ? addressLine({ city: address.city, country: address.country }) : (request?.ship_to ?? other.city);
  if (address) details.push(delivery(address, deal.client_id === me && deal.stage !== "shipped"));
  else if (request?.ship_to) details.push({ label: "Delivery", value: request.ship_to });
  if (buying) details.push({ label: "Paid by", value: buying.buyer === "company" ? "CouldItBeThis" : "You, we pay you back" });
  const by = needByLine(request?.need_by);
  if (by) details.push({ label: "Timing", value: by.replace("Needed by", "By") });

  return {
    id: deal.id,
    title: deal.title,
    stage: Math.max(0, STAGE_KEYS.indexOf(deal.stage)),
    status: deal.status,
    myRole: deal.client_id === me ? "client" : "shopper",
    me,
    other,
    details,
    picture,
    rated: !!rating,
    cancelRequest: deal.cancel_request_reason ?? null,
    cancelRequestedAt: deal.cancel_requested_at ?? null,
    requestedThisStage: !!deal.last_request_stage && deal.last_request_stage === deal.stage,
    declined: !!deal.cancel_declined_at,
    review: !deal.escalated_at ? "none" : deal.escalation_done_at ? "done" : "waiting",
    endReason: deal.end_reason ?? null,
    deliveredAt: deal.delivered_at ?? null,
    movedAt: deal.moved_at ?? null,
    tracking: deal.tracking ? { courier: deal.courier ?? "", number: deal.tracking, url: trackingUrl(deal.courier, deal.tracking) } : null,
    receipt: receipts?.[0] ? { status: receipts[0].status, note: receipts[0].note ?? null } : null,
    quoteCurrency: quote?.currency ?? DEFAULT_CURRENCY,
    quotedItem: quote ? Number(quote.item_price) : null,
    report: report ? { kind: report.kind, status: report.status, photos: report.photos ?? [] } : null,
    payState: deal.pay_state ?? null,
    luxury: deal.luxury ?? false,
    startFrom: deal.start_from ?? null,
    buyer: deal.shopper_id !== me || !deal.pay_state ? null : (buying?.buyer ?? (deal.status === "active" && deal.stage === "accepted" ? "ask" : null)),
    reviewing: deal.reviewing ?? false,
    charged: charged ? money(Number(charged), "CAD") : null,
    messages: (messages ?? []) as ChatMessage[],
  };
}
