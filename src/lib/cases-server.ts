import "server-only";
import { cache } from "react";
import { REOPEN_HOURS, STAGE_KEYS, stageName } from "@/lib/chats";
import { CASE_COLUMNS, type Case, type CaseRow } from "@/lib/cases";
import { trackingUrl } from "@/lib/couriers";
import { dealPicture, getUserId, money } from "@/lib/deals";
import { createClient } from "@/lib/supabase/server";
import type { SupportMessage, SupportSide } from "@/lib/support";

// Reading my own cases. The database only hands over my side of each one.

// newest first, the open one on top
export const getMyCases = cache(async (side: SupportSide): Promise<CaseRow[]> => {
  const me = await getUserId();
  if (!me) return [];
  const supabase = await createClient();
  const { data: chats } = await supabase
    .from("case_chats")
    .select("id, read_id, report:deal_reports(id, case_no, kind, status, return_state, created_at, deal:deals(title))")
    .eq("user_id", me)
    .eq("side", side);
  if (!chats?.length) return [];
  const { data: last } = await supabase.from("case_messages").select("id, chat_id").eq("from_team", true).in("chat_id", chats.map((c) => c.id)).order("id", { ascending: false }).limit(500);
  return chats
    .flatMap((c) => {
      const r = c.report as unknown as { id: string; case_no: number; kind: string; status: CaseRow["status"]; return_state: string | null; created_at: string; deal: { title: string } | null } | null;
      if (!r) return [];
      const newest = last?.find((m) => m.chat_id === c.id)?.id ?? 0;
      return [{ id: r.id, no: Number(r.case_no), kind: r.kind, status: r.status, returning: r.status === "open" && r.return_state === "waiting", title: r.deal?.title ?? "Deal", unread: newest > Number(c.read_id), at: r.created_at }];
    })
    .sort((a, b) => Number(b.status === "open") - Number(a.status === "open") || b.no - a.no);
});

export async function getCase(id: string, side: SupportSide): Promise<Case | null> {
  const me = await getUserId();
  if (!me || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const [{ data: chat }, { data: row }, { data: own }] = await Promise.all([
    supabase.from("case_chats").select("id").eq("report_id", id).eq("user_id", me).eq("side", side).maybeSingle(),
    supabase.from("deal_reports").select("id, deal_id, case_no, kind, photos, status, return_state, client_reopened, resolved_at").eq("id", id).maybeSingle(),
    supabase.rpc("my_case", { p_report: id }), // what only this side may see
  ]);
  if (!chat || !row || !own) return null;
  const r = { ...row, ...(own as { refund_amount: number | null; return_to: "us" | "shopper"; return_label: string | null; return_courier: string | null; return_tracking: string | null }) };
  const client = side === "client";
  const [{ data: messages }, { data: deal }, { data: paid }, { data: photos }, { data: label }, { data: others }, { data: settings }] = await Promise.all([
    supabase.from("case_messages").select(CASE_COLUMNS).eq("chat_id", chat.id).order("id", { ascending: false }).limit(500),
    supabase.from("deals").select("id, title, stage, reviewing, status, request:requests(id, product_id, photos), quote:quotes(item_price, shopper_fee, shipping, currency)").eq("id", r.deal_id).maybeSingle(),
    client ? supabase.rpc("my_payment", { p_deal: r.deal_id }) : { data: null },
    r.photos?.length ? supabase.storage.from("report-photos").createSignedUrls(r.photos, 3600) : { data: [] },
    client && r.return_label && r.return_state === "waiting" ? supabase.storage.from("case-labels").createSignedUrl(r.return_label, 3600) : { data: null },
    supabase.from("deal_reports").select("id").eq("deal_id", r.deal_id).eq("status", "open"),
    supabase.from("team_settings").select("case_name").maybeSingle(),
  ]);
  if (!deal) return null;
  const quote = deal.quote as unknown as { item_price: number; shopper_fee: number; shipping: number; currency: string } | null;
  const total = quote && Number(quote.item_price) + Number(quote.shopper_fee) + Number(quote.shipping);
  const waiting = r.status === "open" && r.return_state === "waiting";
  return {
    id: r.id,
    no: Number(r.case_no),
    side,
    me,
    chatId: chat.id,
    dealId: deal.id,
    title: deal.title,
    picture: await dealPicture(supabase, deal.request as unknown as Parameters<typeof dealPicture>[1]),
    amount: paid ? `${money(Number(paid.total), "CAD")} paid` : quote ? `${money(total!, quote.currency)} quote` : null,
    step: deal.status === "active" ? stageName(STAGE_KEYS.indexOf(deal.stage), !!deal.reviewing) : deal.status === "completed" ? "Finished" : deal.status === "refunded" ? "Refunded" : "Cancelled",
    kind: r.kind,
    photos: (photos ?? []).map((p) => p.signedUrl).filter((u): u is string => !!u),
    status: r.status,
    refund: r.status === "part_refunded" && r.refund_amount !== null ? money(Number(r.refund_amount), paid ? "CAD" : (quote?.currency ?? "CAD")) : null,
    back: waiting
      ? { mine: client, to: r.return_to, label: label?.signedUrl ?? null, courier: client ? r.return_courier : null, tracking: client ? r.return_tracking : null, url: client && r.return_tracking ? trackingUrl(r.return_courier, r.return_tracking) : null }
      : null,
    // the database checks this too (reopen_case)
    canReopen:
      client &&
      !r.client_reopened &&
      !others?.length &&
      ((r.status === "rejected" && deal.status === "active") || (r.status === "part_refunded" && (deal.status === "active" || deal.status === "completed"))) &&
      !!r.resolved_at &&
      Date.now() - Date.parse(r.resolved_at) < REOPEN_HOURS * 36e5,
    team: settings?.case_name ?? "Our team",
    messages: ((messages ?? []) as unknown as SupportMessage[]).reverse(),
  };
}
