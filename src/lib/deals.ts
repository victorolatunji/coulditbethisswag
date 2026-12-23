import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { STAGE_KEYS, type ChatMessage, type DealChat } from "@/lib/chats";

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
    .select("deal_id, body, created_at")
    .in(
      "deal_id",
      deals.map((d) => d.id),
    )
    .order("created_at", { ascending: false })
    .limit(200);

  const chats = await Promise.all(
    deals.map(async (d) => {
      const last = msgs?.find((m) => m.deal_id === d.id);
      return {
        id: d.id as string,
        title: d.title as string,
        other: await otherPerson(supabase, me, d),
        last: last ? { body: last.body as string, at: last.created_at as string } : null,
        hold: ended ? null : holdLabel(d),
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

  const [{ data: request }, { data: quote }, { data: messages }, { data: rating }, { data: report }, other] = await Promise.all([
    supabase.from("requests").select("title, brand, size, condition, ship_to").eq("id", deal.request_id).maybeSingle(),
    supabase.from("quotes").select("item_price, shopper_fee, shipping, currency").eq("id", deal.quote_id).maybeSingle(),
    supabase.from("messages").select("id, sender_id, kind, body, created_at").eq("deal_id", id).order("created_at"),
    supabase.from("ratings").select("deal_id").eq("deal_id", id).maybeSingle(),
    supabase.from("deal_reports").select("*").eq("deal_id", id).maybeSingle(),
    otherPerson(supabase, me, deal),
  ]);

  const details: { label: string; value: string }[] = [];
  if (request) {
    details.push({ label: "Piece", value: [request.brand, request.title].filter(Boolean).join(" ") });
    if (request.size) details.push({ label: "Size", value: request.size });
    details.push({ label: "Condition", value: CONDITIONS[request.condition] ?? request.condition });
  }
  if (quote) {
    const total = Number(quote.item_price) + Number(quote.shopper_fee) + Number(quote.shipping);
    details.push({ label: "Agreed quote", value: `${money(total, quote.currency)} incl. shipping` });
  }
  if (request?.ship_to) details.push({ label: "Delivery", value: request.ship_to });

  return {
    id: deal.id,
    title: deal.title,
    stage: Math.max(0, STAGE_KEYS.indexOf(deal.stage)),
    status: deal.status,
    myRole: deal.client_id === me ? "client" : "shopper",
    me,
    other,
    details,
    rated: !!rating,
    cancelRequest: deal.cancel_request_reason ?? null,
    cancelRequestedAt: deal.cancel_requested_at ?? null,
    requestedThisStage: !!deal.last_request_stage && deal.last_request_stage === deal.stage,
    declined: !!deal.cancel_declined_at,
    review: !deal.escalated_at ? "none" : deal.escalation_done_at ? "done" : "waiting",
    endReason: deal.end_reason ?? null,
    deliveredAt: deal.delivered_at ?? null,
    report: report ? { kind: report.kind, status: report.status, photos: report.photos ?? [] } : null,
    messages: (messages ?? []) as ChatMessage[],
  };
}
