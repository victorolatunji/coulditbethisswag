import { DEFAULT_CURRENCY } from "@/lib/catalog";
import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { fullName } from "@/lib/items";
import { STAGE_KEYS, type ChatMessage, type DealChat } from "@/lib/chats";
import { trackingUrl } from "@/lib/couriers";
import { kindLine, needByLine } from "@/lib/kinds";
import { getPayoutState } from "@/lib/payouts";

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

// our team stopped it and hasn't decided yet. The client only hears it before
// it ships: after that it can still arrive, and just the shopper's pay waits.
const isHeld = (d: Record<string, unknown>, side: "client" | "shopper") =>
  !!d.frozen_at && (side === "shopper" ? d.status === "active" || d.status === "completed" : d.status === "active" && d.stage !== "shipped" && d.stage !== "delivered");

// a short status that matters more than the latest message, if any
function holdLabel(d: Record<string, unknown>, side: "client" | "shopper", caseNo?: number) {
  if (d.payout_hold) return caseNo ? `On hold · Case ${caseNo}` : "On hold · Problem reported";
  if (isHeld(d, side)) return side === "client" ? "Our team is checking it. Your money is safe." : "On hold · Our team is checking";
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
  const onHold = ended ? [] : deals.filter((d) => d.payout_hold).map((d) => d.id as string);
  const [{ data: glances }, pictures, others, { data: cases }] = await Promise.all([
    supabase.rpc("deal_glances", { p_deals: deals.map((d) => d.id) }),
    ended ? new Map<string, Picture>() : orderPictures(supabase, deals.map((d) => d.request as PictureRequest | null)),
    Promise.all(deals.map((d) => otherPerson(supabase, me, d))),
    onHold.length ? supabase.from("deal_reports").select("deal_id, case_no").eq("status", "open").in("deal_id", onHold) : { data: null },
  ]);

  const chats = deals.map((d, i) => {
    // the last line, and what the other side (or the app) wrote since I last opened it
    const g = (glances as { deal_id: string; last_body: string | null; last_at: string | null; unread: number; newest: string | null }[] | null)?.find((x) => x.deal_id === d.id);
    return {
      id: d.id as string,
      title: d.title as string,
      other: others[i],
      last: g?.last_at ? { body: g.last_body ?? "", at: g.last_at } : null,
      hold: ended ? null : holdLabel(d, side, cases?.find((c) => c.deal_id === d.id)?.case_no),
      stage: Math.max(0, STAGE_KEYS.indexOf(d.stage)),
      off: side === "shopper" && !!d.frozen_at && isHeld(d, "client"), // on hold before it ships: greyed out
      reviewing: !!d.reviewing,
      held: side === "client" && isHeld(d, side), // shown as Checking
      unread: ended ? 0 : (g?.unread ?? 0),
      newest: ended ? null : (g?.newest ?? null),
      picture: pictures.get(d.request_id as string) ?? null,
      status: d.status as "active" | "completed" | "cancelled" | "refunded",
      role: (d.client_id === me ? "client" : "shopper") as "client" | "shopper",
      at: (g?.last_at ?? d.created_at) as string,
    };
  });
  // newest message first
  return chats.sort((a, b) => b.at.localeCompare(a.at));
}

// my deals that need a receipt from me before we can pay, and which one
export async function getReceiptsNeeded() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("my_receipts_needed");
  const rows = (data ?? []) as { deal_id: string; kind: "item" | "ship"; again: boolean }[];
  return new Map(rows.map((r) => [r.deal_id, `${r.again ? "New " : ""}${r.kind === "ship" ? "shipping" : "item"} receipt`.replace(/^./, (c) => c.toUpperCase())]));
}

// the piece's picture: from our items, or else the client's first photo
export async function dealPicture(supabase: Awaited<ReturnType<typeof createClient>>, request: PictureRequest | null): Promise<DealChat["picture"]> {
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

type Move = { kind: "refund" | "payout" | "take_back"; why: string; amount: number; status: "waiting" | "sent" | "failed" };

// what was paid back to the client, or paid to the shopper
function moneyLines(moves: Move[], noBank: boolean, paid: number | null): DealChat["details"] {
  const lines: DealChat["details"] = [];
  const back = moves.filter((m) => m.kind === "refund");
  if (back.length) {
    const total = back.reduce((sum, m) => sum + Number(m.amount), 0);
    const fee = paid !== null && back.every((m) => m.why === "cancelled") && total < paid - 0.005 ? "Minus the card fee. " : "";
    lines.push({
      label: "Refund",
      value: money(total, "CAD"),
      note: fee + (back.some((m) => m.status === "failed")
        ? "Your bank sent it back. Our team will contact you."
        : back.some((m) => m.status === "waiting")
          ? "We're sending it now."
          : "Sent. Banks take 5 to 10 business days."),
    });
  }
  for (const m of moves) {
    if (m.kind === "refund") continue;
    lines.push({
      label: m.kind === "take_back" ? "Taken back" : m.why === "item" ? "Item price paid back" : "Your pay",
      value: money(Number(m.amount), "CAD"),
      note: m.kind === "take_back" ? "The client got a refund." : m.status === "sent" ? "On its way to your bank." : noBank ? "Add your bank details in Profile to get it." : "We're sending it now.",
    });
  }
  return lines;
}

// one deal chat, with its pinned summary and messages; null if not yours
export async function getDealChat(id: string): Promise<DealChat | null> {
  const me = await getUserId();
  if (!me || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();

  // the deal with its request and quote, and all that hangs off it, at once
  // (the database only hands over rows from a deal I'm on)
  const [{ data: deal }, { data: messages }, { data: rating }, { data: reports }, { data: receipts }, { data: address }, { data: charged }, { data: buying }, { data: moves }, { data: shipping }, { data: ask }, { data: proof }] = await Promise.all([
    supabase
      .from("deals")
      .select("*, request:requests(*), quote:quotes(*)") // all columns, so a missing newer column can't break the page
      .eq("id", id)
      .maybeSingle(),
    supabase.from("messages").select("id, sender_id, kind, body, created_at").eq("deal_id", id).order("id", { ascending: false }).limit(1000), // the newest ones; the chat sorts them
    supabase.from("ratings").select("deal_id").eq("deal_id", id).maybeSingle(),
    supabase.from("deal_reports").select("id, case_no, kind, status, resolved_at").eq("deal_id", id).order("case_no"), // its cases
    supabase.from("deal_receipts").select("status, note").eq("deal_id", id).eq("shopper_id", me).order("created_at", { ascending: false }).limit(1), // only the shopper's own
    supabase.rpc("deal_address", { p_deal: id }), // from the pay page; the database decides who sees it and when
    supabase.rpc("my_payment", { p_deal: id }), // what they paid in all, only for the client
    supabase.from("deal_buyers").select("*").eq("deal_id", id).maybeSingle(), // only the shopper gets this
    supabase.from("money_moves").select("id, kind, why, amount, status").eq("deal_id", id).neq("status", "dropped").order("created_at"), // each side only sees their own (our team could see both, so it's filtered again below)
    supabase.from("ship_receipts").select("status, note, courier, tracking").eq("deal_id", id).maybeSingle(), // only the shopper gets this
    supabase.from("price_asks").select("old_price, price, why, status, created_at").eq("deal_id", id).maybeSingle(), // a new item price, for both
    supabase.from("price_proofs").select("path").eq("deal_id", id).maybeSingle(), // while it waits for an answer
  ]);
  if (!deal || (deal.client_id !== me && deal.shopper_id !== me)) return null;
  const { request, quote } = deal;
  const mine = deal.shopper_id === me;

  const asked = deal.status === "active" && ask?.status === "asked";
  const [other, picture, { data: canBuy }, { data: extra }, { data: change }, { data: label }, { data: before }, { data: proofLink }, { data: bought }, { data: tooLate }] = await Promise.all([
    otherPerson(supabase, me, deal),
    dealPicture(supabase, request),
    // we haven't paid the store for 3 days, or can't pay it
    mine && (buying?.asked_at || buying?.refused_at) && !buying.paid_at ? supabase.rpc("can_buy", { p_deal: id }) : { data: false },
    asked && !mine ? supabase.rpc("my_price_extra", { p_deal: id }) : { data: null }, // what they'd pay on top
    mine && ask?.status === "accepted" ? supabase.rpc("my_price_change", { p_deal: id }) : { data: null }, // what raising the price takes off my pay
    // our own shipping label, a short-lived private link
    mine && buying?.label_path && deal.status === "active" ? supabase.storage.from("receipts").createSignedUrl(buying.label_path, 3600) : { data: null },
    // where their last parcel shipped from, so they don't type it again
    mine && buying?.buyer === "company" && !buying.pack_at && deal.stage === "checked"
      ? supabase.from("deal_buyers").select("pack_from, deal:deals!inner(shopper_id)").eq("deal.shopper_id", me).not("pack_from", "is", null).order("pack_at", { ascending: false }).limit(1).maybeSingle()
      : { data: null },
    asked && proof ? supabase.storage.from("receipts").createSignedUrl(proof.path, 3600) : { data: null },
    deal.status === "active" && deal.stage === "sourcing" ? supabase.rpc("deal_bought", { p_deal: id }) : { data: deal.stage === "checked" },
    deal.status === "active" && deal.stage === "checked" ? supabase.rpc("too_late_to_cancel", { p_deal: id }) : { data: false },
  ]);

  const details: DealChat["details"] = [];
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
  if (charged) {
    const fees = `Incl. ${money(Number(charged.service), "CAD")} service fee${Number(charged.abroad) > 0 ? ` and ${money(Number(charged.abroad), "CAD")} international fee` : ""}.`;
    details.push({ label: charged.status === "held" ? "Total held on your card" : "Total charged to your card", value: money(Number(charged.total), "CAD"), note: fees });
  }
  // the shopper sees where it's going, not the city in the client's profile
  if (deal.shopper_id === me) other.city = address ? addressLine({ city: address.city, country: address.country }) : (request?.ship_to ?? other.city);
  if (address) details.push(delivery(address, deal.client_id === me && deal.stage !== "shipped"));
  else if (request?.ship_to) details.push({ label: "Delivery", value: request.ship_to });
  // our own shipping label comes next, and the shopper doesn't have it yet
  const noLabel = deal.status === "active" && deal.stage === "checked" && !deal.reviewing && Number(quote?.shipping) > 0 && !buying?.label_at;
  // they buy, and the item price hasn't gone back yet: what it waits for
  const backLater =
    buying?.buyer === "shopper" && ["active", "completed"].includes(deal.status) && !moves?.some((m) => m.kind === "payout")
      ? `Item price back once it's shipped and we approve ${Number(quote?.shipping) > 0 ? "both receipts, item and shipping" : "your receipt"}.`
      : undefined;
  if (mine && buying) details.push({ label: "Item bought by", value: buying.buyer === "company" ? "CouldItBeThis" : "You, we pay you back", note: backLater });
  const by = needByLine(request?.need_by);
  if (request?.speed === "express") details.push({ label: "Shipping", value: "Express" });
  if (by) details.push({ label: "Timing", value: by.replace("Needed by", "By") });
  // a waiting payout can be waiting for the shopper's own bank details
  const bank = mine && moves?.some((m) => m.kind === "payout" && m.status === "waiting") ? await getPayoutState(me) : null;
  // we bought the label, and they quoted less than our estimate
  if (mine && Number(buying?.ship_extra) > 0) details.push({ label: "Shipping above your quote", value: `-${money(Number(buying.ship_extra), "CAD")}` });
  if (Number(change) > 0) details.push({ label: "Price change", value: `-${money(Number(change), "CAD")}` });
  details.push(...moneyLines(((moves ?? []) as Move[]).filter((m) => (m.kind === "refund") !== mine), bank !== null && bank !== "ready", charged ? Number(charged.total) : null));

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
    bought: !!bought,
    tooLate: !!tooLate,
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
    cases: (reports ?? []).map((r) => ({ id: r.id, no: Number(r.case_no), kind: r.kind, status: r.status, decidedAt: r.resolved_at ?? null })),
    payState: deal.pay_state ?? null,
    luxury: deal.luxury ?? false,
    startFrom: deal.start_from ?? null,
    buyer: deal.shopper_id !== me || !deal.pay_state ? null : (buying?.buyer ?? (deal.status === "active" && deal.stage === "accepted" ? "ask" : null)),
    reviewing: deal.reviewing ?? false,
    held: isHeld(deal, mine ? "shopper" : "client"),
    slow: !!deal.reviewing && !!deal.moved_at && Date.now() - Date.parse(deal.moved_at) > 2 * 864e5,
    buying:
      mine && buying?.buyer === "company"
        ? {
            asked: !!buying.asked_at,
            where: buying.buy_where ?? "",
            call: buying.buy_call ?? "",
            link: buying.buy_link ?? "",
            price: buying.buy_price ?? null,
            paid: buying.paid === null ? null : Number(buying.paid),
            canBuy: !!canBuy,
            refused: buying.refused_at ? (buying.refused ?? "") : null,
            needsParcel: noLabel && !buying.pack_at,
            parcel: buying.pack_at ? { l: Number(buying.pack_l), w: Number(buying.pack_w), h: Number(buying.pack_h), kg: Number(buying.pack_kg), from: buying.pack_from } : null,
            quotedParcel: quote?.parcel ?? null,
            lastFrom: before?.pack_from ?? null,
            needsLabel: noLabel && !!buying.pack_at,
            label: buying.label_at ? { courier: buying.label_courier, number: buying.label_tracking, url: label?.signedUrl ?? null } : null,
          }
        : null,
    shipReceipt:
      mine && deal.pay_state === "paid" && buying?.buyer === "shopper" && Number(quote?.shipping) > 0
        ? { status: shipping?.status ?? "none", note: shipping?.note ?? null, sent: shipping?.tracking ? { courier: shipping.courier ?? "", number: shipping.tracking } : null }
        : null,
    newPrice: asked ? { old: Number(ask.old_price), price: Number(ask.price), why: ask.why, at: ask.created_at, proof: proof && proofLink ? { url: proofLink.signedUrl, pdf: proof.path.endsWith(".pdf") } : null, extra: extra ?? null } : null,
    canAskPrice:
      mine && deal.status === "active" && deal.stage === "sourcing" && deal.pay_state === "paid" && !receipts?.length && !buying?.paid_at && (!ask || ask.status === "withdrawn"),
    charged: charged?.status === "paid" ? money(Number(charged.total), "CAD") : null,
    messages: (messages ?? []) as ChatMessage[],
  };
}
