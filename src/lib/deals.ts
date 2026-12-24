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
    .select("*")
    .filter("status", ended ? "neq" : "eq", "active")
    .eq(side === "client" ? "client_id" : "shopper_id", me)
    .order("created_at", { ascending: false });
  if (!deals?.length) return [];

  const { data: msgs } = await supabase
    .from("messages")
    .select("deal_id, sender_id, body, created_at")
    .in(
      "deal_id",
      deals.map((d) => d.id),
    )
    .order("created_at", { ascending: false })
    .limit(200);

  // what I've read: a chat is new when someone else wrote since then
  const { data: reads } = await supabase.from("deal_reads").select("deal_id, read_at").eq("user_id", me);

  // each open order's picture, for the live order cards: our item's photo,
  // or else the client's first photo (a short-lived private link)
  const pictures = new Map<string, { src: string; cutOut: boolean }>();
  if (!ended) {
    const { data: reqs } = await supabase.from("requests").select("id, product_id, photos").in("id", deals.map((d) => d.request_id));
    const itemIds = (reqs ?? []).map((r) => r.product_id).filter(Boolean) as string[];
    const { data: items } = itemIds.length
      ? await supabase.from("items").select("id, photos").in("id", itemIds).eq("state", "published")
      : { data: [] as { id: string; photos: string[] }[] };
    const own = (reqs ?? []).filter((r) => !items?.some((i) => i.id === r.product_id && i.photos?.[0]) && r.photos?.[0]);
    const { data: signed } = own.length
      ? await supabase.storage.from("request-photos").createSignedUrls(own.map((r) => r.photos[0] as string), 3600)
      : { data: [] as { signedUrl: string }[] };
    for (const r of reqs ?? []) {
      const item = items?.find((i) => i.id === r.product_id)?.photos?.[0];
      const i = own.indexOf(r);
      const src = item ?? (i >= 0 ? signed?.[i]?.signedUrl : undefined);
      if (src) pictures.set(r.id as string, { src, cutOut: !!item });
    }
  }

  const chats = await Promise.all(
    deals.map(async (d) => {
      const last = msgs?.find((m) => m.deal_id === d.id);
      // messages from the other side (or the app) since I last opened it, newest first
      const readAt = Date.parse(reads?.find((r) => r.deal_id === d.id)?.read_at ?? "1970-01-01");
      const fresh = ended ? [] : (msgs ?? []).filter((m) => m.deal_id === d.id && m.sender_id !== me && Date.parse(m.created_at) > readAt);
      return {
        id: d.id as string,
        title: d.title as string,
        other: await otherPerson(supabase, me, d),
        last: last ? { body: last.body as string, at: last.created_at as string } : null,
        hold: ended ? null : holdLabel(d),
        stage: Math.max(0, STAGE_KEYS.indexOf(d.stage)),
        unread: fresh.length,
        newest: (fresh[0]?.body as string | undefined) ?? null,
        picture: pictures.get(d.request_id as string) ?? null,
        status: d.status as "active" | "completed" | "cancelled" | "refunded",
        role: (d.client_id === me ? "client" : "shopper") as "client" | "shopper",
        at: (last?.created_at ?? d.created_at) as string,
      };
    }),
  );
  // newest message first
  return chats.sort((a, b) => b.at.localeCompare(a.at));
}

// one deal chat, with its pinned summary and messages; null if not yours
export async function getDealChat(id: string): Promise<DealChat | null> {
  const me = await getUserId();
  if (!me || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();

  const { data: deal } = await supabase
    .from("deals")
    .select("*") // all columns, so a missing newer column can't break the page
    .eq("id", id)
    .maybeSingle();
  if (!deal || (deal.client_id !== me && deal.shopper_id !== me)) return null;

  const [{ data: request }, { data: quote }, { data: messages }, { data: rating }, { data: report }, { data: receipts }, other] = await Promise.all([
    supabase.from("requests").select("*").eq("id", deal.request_id).maybeSingle(),
    supabase.from("quotes").select("item_price, shopper_fee, shipping, currency").eq("id", deal.quote_id).maybeSingle(),
    supabase.from("messages").select("id, sender_id, kind, body, created_at").eq("deal_id", id).order("id", { ascending: false }).limit(1000), // the newest ones; the chat sorts them
    supabase.from("ratings").select("deal_id").eq("deal_id", id).maybeSingle(),
    supabase.from("deal_reports").select("*").eq("deal_id", id).maybeSingle(),
    supabase.from("deal_receipts").select("status, note").eq("deal_id", id).eq("shopper_id", me).order("created_at", { ascending: false }).limit(1), // only the shopper's own
    otherPerson(supabase, me, deal),
  ]);

  // the piece's picture: from our items, or else the client's first photo
  let picture: DealChat["picture"] = null;
  if (request?.product_id) {
    const { data: item } = await supabase.from("items").select("photos").eq("id", request.product_id).eq("state", "published").maybeSingle();
    if (item?.photos?.[0]) picture = { src: item.photos[0], cutOut: true };
  }
  if (!picture && request?.photos?.[0]) {
    const { data } = await supabase.storage.from("request-photos").createSignedUrl(request.photos[0], 3600);
    if (data?.signedUrl) picture = { src: data.signedUrl, cutOut: false };
  }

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
  if (request?.ship_to) details.push({ label: "Delivery", value: request.ship_to });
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
    quoteCurrency: quote?.currency ?? "USD",
    report: report ? { kind: report.kind, status: report.status, photos: report.photos ?? [] } : null,
    messages: (messages ?? []) as ChatMessage[],
  };
}
