import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_CURRENCY, worldLabel } from "@/lib/catalog";
import { addressLine, money } from "@/lib/deals";
import { toItem, type Item } from "@/lib/items";
import { getRequestsToCheck } from "@/lib/admin-checks";
import { getMyProfile } from "@/lib/profile";
import { STAGE_KEYS, type ChatMessage } from "@/lib/chats";
import { writeEmail } from "@/lib/emails";
import { gap, type Bought } from "@/lib/receipts";
import { CASE_COLUMNS } from "@/lib/cases";
import { MESSAGE_COLUMNS, type SupportMessage, type SupportSide } from "@/lib/support";

// Reading for the admin side. The database only lets admins see all of
// this (see the "admin" rules in supabase/migrations).

type Db = Awaited<ReturnType<typeof createClient>>;
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const isAdmin = cache(async () => (await getMyProfile())?.role === "admin");

// names for a set of people: shoppers by their card, clients by their profile
async function names(supabase: Db, clientIds: string[], shopperIds: string[]) {
  const [{ data: clients }, { data: shoppers }] = await Promise.all([
    clientIds.length ? supabase.from("profiles").select("id, display_name, avatar_url").in("id", clientIds) : Promise.resolve({ data: [] as Row[] }),
    shopperIds.length ? supabase.from("shoppers").select("id, name, photo_url").in("id", shopperIds) : Promise.resolve({ data: [] as Row[] }),
  ]);
  const c = new Map((clients ?? []).map((p) => [p.id as string, (p.display_name as string) || "Client"]));
  const s = new Map((shoppers ?? []).map((p) => [p.id as string, p.name as string]));
  const photos = new Map([...(clients ?? []).map((p) => [p.id as string, p.avatar_url]), ...(shoppers ?? []).map((p) => [p.id as string, p.photo_url])] as [string, string | null][]);
  return { client: (id: string) => c.get(id) ?? "Client", shopper: (id: string) => s.get(id) ?? "Shopper", photo: (id: string) => photos.get(id) ?? null };
}

export type AdminDeal = {
  id: string;
  title: string;
  client: string;
  shopper: string;
  stage: string; // Accepted, Sourcing...
  status: "active" | "completed" | "cancelled" | "refunded";
  flag: string | null; // what needs our team, if anything
  paid: string; // what `total` is: Paid, On hold...
  total: string | null;
  at: string;
};

const PAID_LABEL: Record<string, string> = { held: "Held on card", paid: "Paid", released: "Hold dropped", refunded: "Refunded" };
const STAGE_LABEL: Record<string, string> = { accepted: "Accepted", sourcing: "Sourcing", checked: "Checked", shipped: "Shipped", delivered: "Delivered" };

// nobody moved it for 7 days at Sourcing or Checked (is_stuck in the database;
// luxury has its own timing there, and our team gets an alert)
const isStuck = (d: Row) => (d.stage === "sourcing" || d.stage === "checked") && !d.luxury && !!d.moved_at && Date.now() - Date.parse(d.moved_at) > 7 * 864e5;

function flagOf(d: Row) {
  if (d.payout_hold) return "Problem reported";
  if (d.frozen_at) return "On hold: decide";
  if (d.escalated_at && !d.escalation_done_at) return "Review waiting";
  if (d.cancel_requested_at) return "Cancel requested";
  if (isStuck(d)) return `No movement: ${Math.floor((Date.now() - Date.parse(d.moved_at)) / 864e5)} days`;
  return null;
}

async function toDeals(supabase: Db, rows: Row[]): Promise<AdminDeal[]> {
  const n = await names(
    supabase,
    rows.map((d) => d.client_id),
    rows.map((d) => d.shopper_id),
  );
  const { data: quotes } = rows.length
    ? await supabase.from("quotes").select("id, item_price, shopper_fee, shipping, currency").in("id", rows.map((d) => d.quote_id))
    : { data: [] as Row[] };
  const q = new Map((quotes ?? []).map((x) => [x.id as string, x]));
  // what the client's card was charged, or is held for, with our fees. Nothing for deals from before payments.
  const { data: charges } = rows.length ? await supabase.rpc("deal_charges", { p_deals: rows.map((d) => d.id) }) : { data: [] as Row[] };
  const c = new Map(((charges ?? []) as Row[]).map((x) => [x.deal_id as string, x]));
  return rows.map((d) => {
    const quote = q.get(d.quote_id);
    const charge = c.get(d.id);
    return {
      id: d.id,
      title: d.title,
      client: n.client(d.client_id),
      shopper: n.shopper(d.shopper_id),
      stage: d.reviewing ? "Checking" : (STAGE_LABEL[d.stage] ?? d.stage),
      status: d.status,
      flag: d.status === "active" || (d.status === "completed" && d.frozen_at) ? flagOf(d) : null,
      paid: PAID_LABEL[charge?.status as string] ?? (charge ? "Not charged" : "Paid"),
      total: charge ? money(Number(charge.total), "CAD") : quote ? money(Number(quote.item_price) + Number(quote.shopper_fee) + Number(quote.shipping), quote.currency) : null,
      at: d.created_at,
    };
  });
}

// Deals: open ones first (the ones needing us on top), then ended ones
export async function getAdminDeals() {
  const supabase = await createClient();
  const { data } = await supabase.from("deals").select("*").order("created_at", { ascending: false }).limit(300);
  const deals = await toDeals(supabase, data ?? []);
  // receipts to check, on finished deals too (not on cancelled ones: nothing is paid out there); the ones to look closer at first
  const { data: waiting } = await supabase.from("deal_receipts").select("deal_id, signs").eq("status", "waiting").order("created_at").limit(300);
  // shipping receipts to check, stores we still have to pay, and refunds that bounced
  const [{ data: shipping }, { data: buy }, { data: labels }, { data: bounced }] = await Promise.all([
    supabase.from("ship_receipts").select("deal_id").eq("status", "waiting").order("created_at").limit(300),
    supabase.from("deal_buyers").select("deal_id").eq("buyer", "company").not("asked_at", "is", null).is("paid_at", null).limit(300),
    supabase.from("deal_buyers").select("deal_id, deal:deals(quote:quotes(shipping))").eq("buyer", "company").not("pack_at", "is", null).is("label_at", null).limit(300),
    supabase.from("money_moves").select("deal_id").eq("status", "failed").not("deal_id", "is", null).limit(300),
  ]);
  const missing = [...(waiting ?? []), ...(shipping ?? []), ...(bounced ?? [])].map((r) => r.deal_id as string).filter((id) => !deals.some((d) => d.id === id));
  const { data: older } = missing.length ? await supabase.from("deals").select("*").in("id", missing) : { data: [] as Row[] };
  const all = [...deals, ...(await toDeals(supabase, older ?? []))];
  const receipts = (waiting ?? []).flatMap((r) => {
    const d = all.find((x) => x.id === r.deal_id);
    return d && ["active", "completed"].includes(d.status) ? [{ ...d, flag: r.signs?.length ? "Look closer" : "Receipt" }] : [];
  });
  // on the Deals page they stand out too
  for (const d of deals) if (d.status === "active" && !d.flag && receipts.some((r) => r.id === d.id)) d.flag = "Receipt to check";
  for (const { deal_id } of shipping ?? []) {
    const d = all.find((x) => x.id === deal_id);
    if (!d || !["active", "completed"].includes(d.status)) continue;
    if (!receipts.some((r) => r.id === d.id)) receipts.push({ ...d, flag: "Shipping receipt" });
    if (d.status === "active" && !d.flag) d.flag = "Receipt to check";
  }
  const money = [
    ...(buy ?? []).flatMap((b) => all.filter((d) => d.id === b.deal_id && d.status === "active" && d.stage === "Sourcing").map((d) => ({ ...d, flag: "Pay the store" }))),
    ...((labels ?? []) as Row[]).flatMap((b) => all.filter((d) => d.id === b.deal_id && d.status === "active" && d.stage === "Checked" && Number(b.deal?.quote?.shipping) > 0).map((d) => ({ ...d, flag: "Send the label" }))),
    ...[...new Set((bounced ?? []).map((b) => b.deal_id as string))].flatMap((id) => all.filter((d) => d.id === id).map((d) => ({ ...d, flag: "Refund bounced" }))),
  ];
  for (const d of deals) d.flag ??= money.find((m) => m.id === d.id)?.flag ?? null;
  receipts.sort((a, b) => Number(b.flag === "Look closer") - Number(a.flag === "Look closer"));
  // with something for our team to do: on top of the open deals, finished ones too
  const todo = [...new Map([...receipts, ...money, ...deals.filter((d) => d.flag)].map((d) => [d.id, d.flag === "Receipt" ? { ...d, flag: "Receipt to check" } : d])).values()];
  const rest = deals.filter((d) => !todo.some((t) => t.id === d.id));
  return { receipts, money, open: [...todo, ...rest.filter((d) => d.status === "active")], ended: rest.filter((d) => d.status !== "active") };
}

// Deals on hold because their shopper is suspended: our team decides each one
export type HeldDeal = AdminDeal & { shipped: boolean; reported: boolean; weSpent: string | null };
export async function getHeldDeals(id?: string): Promise<HeldDeal[]> {
  const supabase = await createClient();
  let query = supabase.from("deals").select("*").not("frozen_at", "is", null).in("status", ["active", "completed"]).order("frozen_at").limit(300);
  if (id) query = query.eq("id", id);
  const { data } = await query;
  const rows: Row[] = data ?? [];
  if (!rows.length) return [];
  const [deals, { data: bought }] = await Promise.all([
    toDeals(supabase, rows),
    supabase.from("deal_buyers").select("deal_id, paid, label").eq("buyer", "company").in("deal_id", rows.map((d) => d.id)),
  ]);
  return deals.map((d, i) => {
    const b = bought?.find((x) => x.deal_id === d.id);
    const spent = Number(b?.paid ?? 0) + Number(b?.label ?? 0);
    return { ...d, shipped: rows[i].stage === "shipped" || rows[i].stage === "delivered", reported: !!rows[i].payout_hold, weSpent: spent > 0 ? money(spent, "CAD") : null };
  });
}

// Emails the app couldn't send, with the words ready to send by hand
export type FailedEmail = { id: string; side: string; name: string; email: string | null; subject: string; text: string; error: string; at: string };
export async function getFailedEmails(): Promise<FailedEmail[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("failed_emails");
  return ((data ?? []) as Row[]).map((e) => {
    const { subject, text } = writeEmail({ side: e.side, kind: e.kind, deal: e.deal_id, data: e.data ?? {} });
    return { id: e.id, side: e.side, name: e.name, email: e.email ?? null, subject, text, error: e.error ?? "Not sent", at: e.created_at };
  });
}

// Reviews: a shopper declined a cancel and the client asked us to look
export async function getReviews() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("deals")
    .select("*")
    .not("escalated_at", "is", null)
    .is("escalation_done_at", null)
    .eq("status", "active")
    .order("escalated_at");
  const rows = data ?? [];
  const deals = await toDeals(supabase, rows);
  // the client's reason and the shopper's answer are in the chat's system lines
  const { data: lines } = rows.length
    ? await supabase.from("messages").select("deal_id, body, created_at").in("deal_id", rows.map((d) => d.id)).eq("kind", "system").order("created_at")
    : { data: [] as Row[] };
  return deals.map((d, i) => ({
    ...d,
    reason: rows[i].cancel_request_reason as string | null,
    askedAt: rows[i].escalated_at as string,
    history: (lines ?? []).filter((l) => l.deal_id === d.id).map((l) => l.body as string).slice(-4),
  }));
}

// a case: one report, with our two chats about it
export type AdminReport = {
  id: string;
  no: number;
  dealId: string;
  title: string;
  client: string;
  shopper: string;
  clientId: string | null;
  shopperId: string | null;
  kind: string;
  note: string | null;
  photos: string[]; // short-lived links
  status: "open" | "refunded" | "part_refunded" | "rejected";
  refund: number | null;
  adminNote: string | null;
  total: string | null;
  currency: string;
  at: string;
  before: string | null; // reopened: what we decided the first time
  returning: boolean; // waiting for the piece to come back
  answerBy: string | null; // the client's next update is due (open, and nothing to wait for)
  late: boolean;
  wrote: { client: boolean; shopper: boolean }; // waiting for our answer
};

// Reports: problems after Shipped. One report, with its photos, when `id` is given.
export async function getReports(id?: string): Promise<AdminReport[]> {
  const supabase = await createClient();
  let query = supabase.rpc("admin_reports").select("*").order("created_at", { ascending: false }).limit(300);
  if (id) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return [];
    query = query.eq("id", id);
  }
  const { data: reports } = await query;
  const rows = (reports ?? []) as Row[];
  if (!rows.length) return [];
  const { data: dealRows } = await supabase.from("deals").select("*").in("id", rows.map((r) => r.deal_id));
  const deals = new Map((await toDeals(supabase, dealRows ?? [])).map((d) => [d.id, d]));
  const people = new Map((dealRows ?? []).map((d) => [d.id as string, d]));
  const { data: quotes } = await supabase.from("quotes").select("id, currency").in("id", (dealRows ?? []).map((d) => d.quote_id));
  const currency = new Map((dealRows ?? []).map((d) => [d.id as string, (quotes ?? []).find((q) => q.id === d.quote_id)?.currency ?? DEFAULT_CURRENCY]));

  // only our team can open these
  const { data: notes } = await supabase.from("report_notes").select("report_id, note").in("report_id", rows.map((r) => r.id));
  const { data: chats } = await supabase.from("case_chats").select("id, report_id, side, waiting_since").in("report_id", rows.filter((r) => r.status === "open").map((r) => r.id));
  // our newest answer to each client, for when the next one is due
  const { data: answers } = await supabase
    .from("case_messages")
    .select("chat_id, created_at")
    .eq("from_team", true)
    .eq("kind", "user")
    .in("chat_id", (chats ?? []).filter((c) => c.side === "client").map((c) => c.id))
    .order("id", { ascending: false })
    .limit(1000);

  return Promise.all(
    rows.map(async (r) => {
      const d = deals.get(r.deal_id);
      let photos: string[] = [];
      if (id && r.photos?.length) {
        const { data } = await supabase.storage.from("report-photos").createSignedUrls(r.photos, 3600);
        photos = (data ?? []).map((p) => p.signedUrl).filter(Boolean) as string[];
      }
      const [mine, theirs] = ["client", "shopper"].map((side) => (chats ?? []).find((c) => c.report_id === r.id && c.side === side));
      const returning = r.status === "open" && r.return_state === "waiting";
      const from = r.reopened_at ?? r.created_at;
      const answered = (answers ?? []).find((a) => a.chat_id === mine?.id && a.created_at > from)?.created_at; // the same times as case_nudges in the database
      const due = r.status === "open" && !returning ? Date.parse(answered ?? from) + (answered ? 48 : 24) * 36e5 : null;
      return {
        id: r.id,
        no: Number(r.case_no),
        before: r.before ?? null,
        returning,
        answerBy: due === null ? null : new Date(due).toISOString(),
        late: due !== null && due < Date.now(),
        wrote: { client: !!mine?.waiting_since, shopper: !!theirs?.waiting_since },
        dealId: r.deal_id,
        title: d?.title ?? "Deal",
        client: d?.client ?? "Client",
        shopper: d?.shopper ?? "Shopper",
        clientId: people.get(r.deal_id)?.client_id ?? null,
        shopperId: people.get(r.deal_id)?.shopper_id ?? null,
        kind: r.kind,
        note: r.note ?? null,
        photos,
        status: r.status,
        refund: r.refund_amount === null ? null : Number(r.refund_amount),
        adminNote: (notes ?? []).find((n) => n.report_id === r.id)?.note ?? null,
        total: d?.total ?? null,
        currency: currency.get(r.deal_id) ?? DEFAULT_CURRENCY,
        at: r.created_at,
      };
    }),
  );
}

export type CaseChat = { id: string; userId: string; name: string; photo: string | null; waiting: boolean; readId: number; messages: SupportMessage[] };
export type AdminCase = {
  name: string; // ours, in every case
  chats: Partial<Record<SupportSide, CaseChat>>;
  cover: { shopper: boolean; has: number; company: boolean; owes: number; fee: number }; // fee: a part refund we cover takes up to this from the shopper's fee first
  back: { state: "waiting" | "back" | "skipped"; to: "us" | "shopper"; courier: string | null; tracking: string | null; label: string | null } | null;
  canReopen: boolean;
  fraud: boolean;
  debt: Debt | null;
};

// what only one case's own page needs, next to getReports(id)
export async function getAdminCase(id: string): Promise<AdminCase | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const [{ data: report }, { data: chats }, { data: cover }, { data: settings }, debts] = await Promise.all([
    supabase.rpc("admin_reports").select("*, deal:deals(status)").eq("id", id).maybeSingle(),
    supabase.from("case_chats").select("*").eq("report_id", id),
    supabase.rpc("case_cover", { p_report: id }),
    supabase.from("team_settings").select("case_name").maybeSingle(),
    getDebts(id),
  ]);
  if (!report) return null;
  const r = report as Row;
  const who = (side: SupportSide) => (chats ?? []).find((c) => c.side === side);
  const [lists, { data: client }, { data: shopper }, { data: label }, { data: open }] = await Promise.all([
    Promise.all((chats ?? []).map((c) => supabase.from("case_messages").select(CASE_COLUMNS).eq("chat_id", c.id).order("id", { ascending: false }).limit(500))),
    supabase.from("profiles").select("display_name, avatar_url").eq("id", who("client")?.user_id).maybeSingle(),
    supabase.from("shoppers").select("name, photo_url").eq("id", who("shopper")?.user_id).maybeSingle(),
    r.return_label ? supabase.storage.from("case-labels").createSignedUrl(r.return_label, 3600) : { data: null },
    supabase.from("deal_reports").select("id").eq("deal_id", r.deal_id).eq("status", "open"),
  ]);
  const chat = (side: SupportSide, name: string, photo: string | null): CaseChat | undefined => {
    const i = (chats ?? []).findIndex((c) => c.side === side);
    if (i < 0) return undefined;
    const c = chats![i];
    return { id: c.id, userId: c.user_id, name, photo, waiting: !!c.waiting_since, readId: Number(c.team_read_id), messages: ((lists[i].data ?? []) as unknown as SupportMessage[]).reverse() };
  };
  const deal = r.deal as { status: string } | null;
  return {
    name: settings?.case_name ?? "",
    chats: { client: chat("client", client?.display_name ?? "Client", client?.avatar_url ?? null), shopper: chat("shopper", shopper?.name ?? "Shopper", shopper?.photo_url ?? null) },
    cover: { shopper: !!cover?.shopper, has: Number(cover?.has ?? 0), company: !!cover?.company, owes: Number(cover?.owes ?? 0), fee: Number(cover?.fee ?? 0) },
    back: r.return_state ? { state: r.return_state, to: r.return_to, courier: r.return_courier, tracking: r.return_tracking, label: label?.signedUrl ?? null } : null,
    canReopen: ["rejected", "part_refunded"].includes(r.status) && ["active", "completed"].includes(deal?.status ?? "") && !open?.length,
    fraud: !!r.fraud,
    debt: debts[0] ?? null,
  };
}

// What shoppers still owe us after fraud
export type Debt = { id: string; shopper: string; amount: number; reportId: string | null; caseNo: number | null; at: string };
export async function getDebts(reportId?: string): Promise<Debt[]> {
  const supabase = await createClient();
  let query = supabase.from("shopper_debts").select("id, amount, report_id, created_at, shopper:shoppers(name), report:deal_reports(case_no)").is("settled_at", null).order("created_at");
  if (reportId) query = query.eq("report_id", reportId);
  const { data } = await query;
  return (data ?? []).map((d) => ({
    id: d.id,
    amount: Number(d.amount),
    reportId: d.report_id,
    at: d.created_at,
    shopper: (d.shopper as unknown as { name: string } | null)?.name ?? "Shopper",
    caseNo: Number((d.report as unknown as { case_no: number } | null)?.case_no) || null,
  }));
}

// The money on a deal: what went out or still has to (deal_money in the database)
export type DealMoney = {
  item: number;
  shipping: number;
  disputed: "open" | "lost" | null;
  test: boolean;
  bank: boolean; // the shopper's bank details are in
  moves: { id: string; kind: "refund" | "payout" | "take_back"; why: string; amount: number; status: "waiting" | "sent" | "failed"; problem: string | null; at: string }[];
};
// when we pay for the item
export type Buying = {
  where: string | null;
  call: string | null;
  link: string | null;
  parcel: { l: number; w: number; h: number; kg: number; from: string } | null; // packed: what the label is for
  // a label dearer than the quote
  extra: number; // what came off the shopper's pay for it
  margin: number | null; // about what we keep if the label costs no more than quoted
  sent: { courier: string; tracking: string; url: string | null } | null; // the label the shopper got
  price: number | null;
  paid: number | null;
  label: number | null;
  asked: boolean;
  refused: string | null;
};
// the shopper asked the client for a new item price
export type NewPrice = { old: number; price: number; why: string; status: "asked" | "accepted" | "declined" | "withdrawn" | "expired"; at: string; proof: string | null; times: number };
export type ShipReceipt = { paid: number; currency: string; url: string | null; pdf: boolean; status: "waiting" | "approved" | "again"; note: string | null; at: string; sent: { courier: string; tracking: string } | null };

export type AdminReceipt = {
  id: string;
  cad: boolean; // needs the amount in CA$ to be approved
  deal: "open" | "shipped" | "ended"; // can a strike still cancel it?
  bought: Bought;
  quoted: string;
  paid: string;
  reason: string | null; // the shopper's, when the price is off the quote
  gap: number | null; // % off the quote, when it's the same currency
  signs: string[]; // in words
  files: { url: string; pdf: boolean; label: string }[]; // short-lived links
  status: "waiting" | "approved" | "again" | "strike";
  note: string | null;
  at: string;
};

const SIGNS: Record<string, string> = {
  price: "The price is more than 5% off the quote",
  same_file: "The same file was sent on another deal",
  not_live: "A photo wasn't taken live in the app",
};

// A deal's receipts, newest first
async function getReceipts(supabase: Db, deal: Row, buyer: string | undefined): Promise<AdminReceipt[]> {
  const [{ data }, { data: quote }] = await Promise.all([
    supabase.from("deal_receipts").select("*").eq("deal_id", deal.id).order("created_at", { ascending: false }),
    supabase.from("quotes").select("item_price, currency").eq("id", deal.quote_id).maybeSingle(),
  ]);
  return Promise.all(
    (data ?? []).map(async (r) => {
      const files = (r.files ?? []) as Row[];
      const { data: links } = await supabase.storage.from("receipts").createSignedUrls(files.map((f) => f.path as string), 3600);
      const marks = [...new Set(files.map((f) => f.mark as string | null).filter(Boolean))].join(", ");
      return {
        id: r.id,
        cad: r.currency !== "CAD" && !!deal.pay_state && buyer !== "company",
        deal: deal.status !== "active" ? "ended" : ["shipped", "delivered"].includes(deal.stage) ? "shipped" : "open",
        bought: r.bought,
        quoted: quote ? money(Number(quote.item_price), quote.currency) : "–",
        paid: money(Number(r.paid), r.currency) + (r.currency === "USD" ? " USD" : ""), // "$" alone could be read as CA$
        reason: r.reason ?? null,
        gap: quote ? gap(Number(r.paid), r.currency, Number(quote.item_price), quote.currency) : null,
        signs: ((r.signs ?? []) as string[]).map((s) => (s === "edited" ? `An editing or AI tool's name is inside a file: ${marks}` : (SIGNS[s] ?? s))),
        files: files.flatMap((f, i) => {
          const url = links?.[i]?.signedUrl;
          return url ? [{ url, pdf: String(f.path).endsWith(".pdf"), label: `${f.kind === "piece" ? "Piece" : "Receipt"}${f.live ? " · live" : ""}` }] : [];
        }),
        status: r.status,
        note: r.note ?? null,
        at: r.created_at,
      };
    }),
  );
}

// Messages to our team: who's waiting for an answer (longest first), then the rest
export type AdminChat = { id: string; side: SupportSide; name: string; waiting: boolean; last: string; deal: string | null; at: string };
export async function getSupportChats(): Promise<AdminChat[]> {
  const supabase = await createClient();
  const pick = () => supabase.from("support_chats").select("id, user_id, side, waiting_since, last_at");
  const [{ data: waiting }, { data: rest }] = await Promise.all([
    pick().not("waiting_since", "is", null).order("waiting_since").limit(200),
    pick().is("waiting_since", null).order("last_at", { ascending: false }).limit(100),
  ]);
  const rows: Row[] = [...(waiting ?? []), ...(rest ?? [])];
  if (!rows.length) return [];
  const people = (side: SupportSide) => rows.filter((r) => r.side === side).map((r) => r.user_id as string);
  const [n, { data: messages }] = await Promise.all([
    names(supabase, people("client"), people("shopper")),
    supabase.from("support_messages").select("chat_id, deal_id, body, photos, from_team").in("chat_id", rows.map((r) => r.id)).order("id", { ascending: false }).limit(1000),
  ]);
  const list = (messages ?? []) as Row[]; // newest first
  const dealOf = (chat: string) => list.find((m) => m.chat_id === chat && !m.from_team)?.deal_id as string | null | undefined;
  const ids = [...new Set(rows.map((r) => dealOf(r.id)).filter((id): id is string => !!id))];
  const { data: deals } = ids.length ? await supabase.from("deals").select("id, title").in("id", ids) : { data: [] as Row[] };
  const titles = new Map((deals ?? []).map((d) => [d.id as string, d.title as string]));
  return rows.map((r) => {
    const last = list.find((m) => m.chat_id === r.id);
    return {
      id: r.id,
      side: r.side,
      name: n[r.side as SupportSide](r.user_id),
      waiting: !!r.waiting_since,
      last: last ? `${last.from_team ? "You: " : ""}${last.body || (last.photos?.length ? "Photo" : "")}` : "",
      deal: titles.get(dealOf(r.id) ?? "") ?? null,
      at: r.last_at,
    };
  });
}

// One person's chat with our team, and the deals it's about
export async function getSupportChat(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data: chat } = await supabase.from("support_chats").select("id, user_id, side, waiting_since, team_read_id").eq("id", id).maybeSingle();
  if (!chat) return null;
  const side = chat.side as SupportSide;
  const [n, { data }] = await Promise.all([
    names(supabase, side === "client" ? [chat.user_id] : [], side === "shopper" ? [chat.user_id] : []),
    supabase.from("support_messages").select(MESSAGE_COLUMNS).eq("chat_id", id).order("id", { ascending: false }).limit(500),
  ]);
  const messages = ((data ?? []) as SupportMessage[]).reverse(); // oldest first
  const ids = [...new Set(messages.map((m) => m.deal_id).filter((d): d is string => !!d))].reverse();
  const { data: rows } = ids.length ? await supabase.from("deals").select("*").in("id", ids) : { data: [] as Row[] };
  const deals = await toDeals(supabase, rows ?? []);
  deals.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); // the latest one it's about first
  return { id, side, userId: chat.user_id as string, name: n[side](chat.user_id), photo: n.photo(chat.user_id), waiting: !!chat.waiting_since, readId: chat.team_read_id as number, messages, deals };
}

// One deal with its whole chat, read only
export async function getAdminDeal(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data: d } = await supabase.from("deals").select("*").eq("id", id).maybeSingle();
  if (!d) return null;
  const { data: buying } = await supabase.from("deal_buyers").select("*").eq("deal_id", id).maybeSingle();
  const [[deal], { data: messages }, { data: request }, receipts, { data: address }, { data: dealMoney }, { data: ship }, { data: ask }, { data: proof }, { data: margin }, { count: raised }, { data: quoted }] = await Promise.all([
    toDeals(supabase, [d]),
    supabase.from("messages").select("id, sender_id, kind, body, created_at").eq("deal_id", id).order("id", { ascending: false }).limit(1000), // the newest ones
    supabase.from("requests").select("brand, size, condition, ship_to, speed").eq("id", d.request_id).maybeSingle(),
    getReceipts(supabase, d, buying?.buyer),
    supabase.rpc("deal_address", { p_deal: id, p_team: true }), // the full one, for lost or wrong deliveries
    supabase.rpc("deal_money", { p_deal: id }),
    supabase.from("ship_receipts").select("*").eq("deal_id", id).maybeSingle(),
    supabase.from("price_asks").select("*").eq("deal_id", id).maybeSingle(),
    supabase.from("price_proofs").select("path").eq("deal_id", id).maybeSingle(),
    buying?.pack_at ? supabase.rpc("label_margin", { p_deal: id }) : { data: null },
    // how often this shopper asked for more, on any deal
    supabase.from("price_asks").select("deal_id, deal:deals!inner(shopper_id)", { count: "exact", head: true }).eq("deal.shopper_id", d.shopper_id).neq("status", "withdrawn"),
    supabase.from("quotes").select("ship_estimate").eq("id", d.quote_id).maybeSingle(),
  ]);
  const signed = async (path?: string) => (path ? ((await supabase.storage.from("receipts").createSignedUrl(path, 3600)).data?.signedUrl ?? null) : null);
  const [link, proofLink, labelLink] = await Promise.all([signed(ship?.path), signed(proof?.path), signed(buying?.label_path)]);
  return {
    ...deal,
    clientId: d.client_id as string,
    shopperId: d.shopper_id as string,
    stageIndex: Math.max(0, STAGE_KEYS.indexOf(d.stage)),
    reviewing: !!d.reviewing,
    endReason: (d.end_reason as string | null) ?? null,
    tracking: d.tracking ? `${d.courier} ${d.tracking}` : null,
    request: request ?? null,
    express: request?.speed === "express",
    shipEstimate: quoted?.ship_estimate == null ? null : Number(quoted.ship_estimate),
    money: (dealMoney as DealMoney | null) ?? null,
    buying: buying?.buyer === "company" ? ({ where: buying.buy_where ?? null, call: buying.buy_call ?? null, link: buying.buy_link ?? null, parcel: buying.pack_at ? { l: Number(buying.pack_l), w: Number(buying.pack_w), h: Number(buying.pack_h), kg: Number(buying.pack_kg), from: buying.pack_from } : null, extra: Number(buying.ship_extra ?? 0), margin: margin === null || margin === undefined ? null : Number(margin), sent: buying.label_at ? { courier: buying.label_courier, tracking: buying.label_tracking, url: labelLink } : null, price: buying.buy_price ?? null, paid: buying.paid ?? null, label: buying.label ?? null, asked: !!buying.asked_at, refused: buying.refused_at ? (buying.refused ?? "") : null } as Buying) : null,
    newPrice: ask ? ({ old: Number(ask.old_price), price: Number(ask.price), why: ask.why, status: ask.status, at: ask.created_at, proof: proofLink, times: raised ?? 0 } as NewPrice) : null,
    ship: ship
      ? ({ paid: Number(ship.paid), currency: ship.currency, url: link, pdf: ship.path.endsWith(".pdf"), status: ship.status, note: ship.note ?? null, at: ship.created_at, sent: ship.tracking ? { courier: ship.courier, tracking: ship.tracking } : null } as ShipReceipt)
      : null,
    buyer: (buying?.buyer as "shopper" | "company" | undefined) ?? null,
    address: address ? addressLine(address) : null,
    receipts,
    messages: ((messages ?? []) as ChatMessage[]).reverse(), // oldest first
  };
}

export type AdminShopper = {
  id: string;
  name: string;
  handle: string;
  city: string;
  vetted: boolean;
  flagged: boolean;
  cantGet: number;
  rating: number | null;
  finds: number;
  applied: boolean; // asked to be vetted
  strikes: number;
  suspended: boolean;
  photo?: string;
};
export type AdminClient = { id: string; name: string; photo?: string; city: string; since: string };

// Accounts: every shopper card, and every client (no admins, no one with a shopper card)
export async function getAccounts() {
  const supabase = await createClient();
  const [{ data: cardRows }, { data: people }] = await Promise.all([
    supabase.rpc("admin_shoppers").order("created_at", { ascending: false }),
    supabase.from("profiles").select("id, display_name, avatar_url, city, role, created_at").order("created_at", { ascending: false }).limit(500),
  ]);
  const shoppers = (cardRows ?? []) as Row[];
  const cards = new Set(shoppers.map((s) => s.id));
  return {
    shoppers: shoppers.map(
      (s): AdminShopper => ({
        id: s.id,
        name: s.name,
        handle: s.handle,
        city: s.city,
        vetted: !!s.vetted,
        flagged: !!s.flagged,
        cantGet: s.cant_get_count ?? 0,
        rating: s.rating_avg === null ? null : Number(s.rating_avg),
        finds: s.finds ?? 0,
        applied: !!s.vetting_applied_at,
        strikes: s.strikes ?? 0,
        suspended: !!s.suspended,
        photo: s.photo_url ?? undefined,
      }),
    ),
    clients: (people ?? [])
      .filter((p) => p.role !== "admin" && !cards.has(p.id))
      .map(
        (p): AdminClient => ({
          id: p.id,
          name: p.display_name || "No name",
          photo: p.avatar_url ?? undefined,
          city: p.city ?? "",
          since: p.created_at,
        }),
      ),
  };
}

// People applying to be a shopper, longest waiting first
export type Application = { id: string; name: string; city: string; worlds: string[]; sources: string; experience: string; link: string | null; at: string };
export async function getApplications(): Promise<Application[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("shopper_applications").select("*").eq("status", "waiting").order("created_at").limit(200);
  return (data ?? []).map((a) => ({
    id: a.id,
    name: a.name,
    city: a.city,
    worlds: (a.worlds as string[]).map(worldLabel),
    sources: a.sources,
    experience: a.experience,
    link: a.link ?? null,
    at: a.created_at,
  }));
}

// Items: every piece, newest change first (only admins get drafts and hidden ones)
export async function getAdminItems(): Promise<{ items: Item[]; failed: boolean }> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("items").select("*").order("updated_at", { ascending: false }).limit(500);
  return { items: (data ?? []).map(toItem), failed: !!error };
}

export async function getAdminItem(id: string): Promise<Item | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("items").select("*").eq("id", id).maybeSingle();
  return data ? toItem(data) : null;
}

// Home: how many of each thing needs us
export async function getAdminCounts() {
  const supabase = await createClient();
  const head = { count: "exact" as const, head: true };
  const [reports, reviews, deals, toVet, flags, appeals, drafts, applications, messages, toCheck] = await Promise.all([
    supabase.from("deal_reports").select("id", head).eq("status", "open"),
    supabase.from("deals").select("id", head).not("escalated_at", "is", null).is("escalation_done_at", null).eq("status", "active"),
    supabase.from("deals").select("id", head).eq("status", "active"),
    supabase.rpc("admin_shoppers", {}, head).eq("vetted", false).not("vetting_applied_at", "is", null),
    supabase.from("chat_flags").select("id", head).eq("status", "open"),
    supabase.from("strikes").select("id", head).eq("appeal_status", "open"),
    supabase.from("items").select("id", head).eq("state", "draft"),
    supabase.from("shopper_applications").select("id", head).eq("status", "waiting"),
    supabase.from("support_chats").select("id", head).not("waiting_since", "is", null),
    getRequestsToCheck(),
  ]);
  return {
    reports: reports.count ?? 0,
    reviews: reviews.count ?? 0,
    deals: deals.count ?? 0,
    toVet: toVet.count ?? 0,
    flags: flags.count ?? 0,
    appeals: appeals.count ?? 0,
    requests: toCheck.length,
    drafts: drafts.count ?? 0,
    applications: applications.count ?? 0,
    messages: messages.count ?? 0,
  };
}

export type AdminFlag = {
  id: string;
  dealId: string;
  title: string;
  who: string;
  whoId: string | null; // null: the account is gone
  isShopper: boolean;
  original: string;
  reasons: string[];
  status: "open" | "dismissed" | "strike";
  at: string;
};

// Chat flags: contact details or talk of going outside the app
export async function getFlags(): Promise<AdminFlag[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("chat_flags").select("*").order("created_at", { ascending: false }).limit(300);
  const rows = data ?? [];
  if (!rows.length) return [];
  const { data: dealRows } = await supabase.from("deals").select("id, title, client_id, shopper_id").in("id", rows.map((f) => f.deal_id));
  const d = new Map((dealRows ?? []).map((x) => [x.id as string, x]));
  const n = await names(
    supabase,
    (dealRows ?? []).map((x) => x.client_id),
    (dealRows ?? []).map((x) => x.shopper_id),
  );
  return rows.map((f) => {
    const deal = d.get(f.deal_id);
    const isShopper = deal?.shopper_id === f.sender_id;
    return {
      id: f.id,
      dealId: f.deal_id,
      title: deal?.title ?? "Deal",
      who: isShopper ? n.shopper(f.sender_id) : n.client(f.sender_id),
      whoId: f.sender_id ?? null,
      isShopper,
      original: f.original,
      reasons: f.reasons ?? [],
      status: f.status,
      at: f.created_at,
    };
  });
}
