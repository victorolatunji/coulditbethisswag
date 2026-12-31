import "server-only";
import { END_LABELS, STAGE_KEYS, stageName } from "@/lib/chats";
import { getUserId } from "@/lib/deals";
import { FAQ, SHOPPER_FAQ, type FaqGroup } from "@/lib/faq";
import { createClient } from "@/lib/supabase/server";
import { GENERAL as NO_DEAL, MESSAGE_COLUMNS, WRONG, type Help, type SupportMessage, type SupportSide, type SupportStart, type TopicLabel } from "@/lib/support";

// Reading for the chat with our team, and the automatic answers. The answers
// only come from the FAQ and from the deal itself: nothing is made up.

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

// an FAQ answer by its question (left out if that question ever changes)
function faq(groups: FaqGroup[], q: string): Help[] {
  const found = groups.flatMap((g) => g.items).find((i) => i.q === q);
  return found ? [{ q, a: found.a }] : [];
}

function onHold(d: Row, side: SupportSide) {
  const client = side === "client";
  if (d.payout_hold) return `The deal is on hold while our team reviews the problem ${client ? "you" : "the client"} reported.`;
  const shipped = d.stage === "shipped" || d.stage === "delivered";
  if (d.frozen_at && !shipped) return client ? "Our team is checking it before it goes on. Your money is safe." : "Our team is checking this deal. Don't buy or ship anything until they're done.";
  if (d.frozen_at && !client) return "Our team is checking this deal. Your pay waits until they're done.";
  if (d.escalated_at && !d.escalation_done_at) return "Our team is reviewing the cancel request. The deal is paused until we decide.";
  if (d.cancel_requested_at) {
    return client
      ? "You asked to cancel. The deal is paused until your shopper answers. With no answer within 24 hours, it cancels by itself, or our team decides if the piece is already bought."
      : "The client asked to cancel. Agree or decline in the deal chat within 24 hours. With no answer, it cancels by itself, or our team decides if the piece is already bought.";
  }
  return null;
}

function clientHelp(d: Row): Help[] {
  if (d.status === "completed") return faq(FAQ, "What happens to the chat when a deal ends?");
  if (d.status !== "active") {
    const why = END_LABELS[d.end_reason as string];
    return [
      ...(why ? [{ q: "Why did this deal end?", a: `The reason given: ${why}.` }] : []),
      { q: "Do I get my money back?", a: d.pay_state === "held"
          ? "Your card wasn't charged."
          : "Yes. You get everything back. Only if you changed your mind after your card was charged, the card fee comes off. Banks take 5 to 10 business days." },
    ];
  }
  const parcel = d.tracking ? `${d.courier ? `${d.courier}, tracking` : "Tracking"} number ${d.tracking}.` : "The tracking number will be in your deal chat.";
  const where: Record<string, string> = {
    accepted: d.luxury
      ? "Your shopper starts once your payment is confirmed. Luxury pieces take longer."
      : "Your shopper hasn't started yet. They have 3 days to start after you accept, or the deal is cancelled by itself and you get a full refund.",
    sourcing: d.luxury
      ? "Your shopper is getting it now. Luxury pieces take longer, and you get an update every week."
      : "Your shopper is getting it now. Next, they check it, then they ship it.",
    checked: d.reviewing
      ? "Your shopper has it, and our team is reviewing it before it ships."
      : "Your shopper has checked it. Next, they ship it and you get the tracking number.",
    shipped: `It's on its way. ${parcel} Once you have it, tap Confirm delivery in your deal chat.`,
    delivered: `Your shopper marked it as delivered.${d.tracking ? ` ${parcel}` : ""} If it isn't there, tap ${WRONG}.`,
  };
  const shipped = d.stage === "shipped" || d.stage === "delivered";
  return [
    { q: "Where's my piece?", a: onHold(d, "client") ?? where[d.stage as string] ?? "Open your deal chat to see its step." },
    {
      q: "Can I cancel?",
      a: shipped
        ? "No. Once a piece has shipped, nobody can cancel. If something's wrong with it, report it here."
        : d.tooLate
          ? "This one can't be cancelled any more. Need help? Message our team here."
        : d.stage === "accepted"
          ? `Yes. Tap Cancel deal in your deal chat. ${d.pay_state === "held" ? "Your card isn't charged." : d.pay_state === "paid" ? "You get your money back, minus the card fee." : "You get a full refund."}`
          : d.luxury
            ? "Sourcing has started, so our team decides. Tap Request cancel in your deal chat, once per stage. If you changed your mind, you get your money back, minus the card fee."
            : "Sourcing has started, so your shopper decides. Tap Request cancel in your deal chat, once per stage. With no answer within 24 hours, it cancels by itself, or our team decides if the piece is already bought. You get your money back, minus the card fee.",
    },
    ...(shipped ? faq(FAQ, "What happens after my piece is delivered?") : faq(FAQ, "When do I pay?")),
  ];
}

const RECEIPT: Record<string, string> = {
  waiting: "Our team is looking at it. We can't pay you before it's approved.",
  approved: "Yes, our team has checked it. If you bought the piece, we check your shipping receipt too.",
  strike: "No. Our team gave a strike for it. You can appeal it once, in your Profile. If the deal is still open, send a new receipt in the deal chat.",
};

function shopperHelp(d: Row, receipt: Row | undefined): Help[] {
  const paid = faq(SHOPPER_FAQ, "When do I get paid?");
  const mine: Help[] = !receipt
    ? []
    : [
        {
          q: "Is my receipt OK?",
          a:
            receipt.status === "again"
              ? `Not yet. Our team asked for another one${receipt.note ? `: "${receipt.note}"` : "."} Send it in the deal chat.`
              : d.reviewing && receipt.status === "waiting"
                ? "Our team is looking at it. You can ship once it's approved."
                : (RECEIPT[receipt.status as string] ?? RECEIPT.waiting),
        },
      ];
  if (d.status !== "active") return [...mine, ...paid];
  const buying = [d.deal_buyers].flat()[0] as Row | undefined; // who pays for the item
  const company = buying?.buyer === "company";
  const next: Record<string, string> = {
    accepted: d.luxury
      ? "Wait until the client's payment is confirmed: the deal chat shows when. Then move it to Sourcing."
      : "Move it to Sourcing when you start. You have 3 days after the client accepts, or the deal is cancelled by itself.",
    sourcing: !company
      ? "Buy the piece and check it. Then send your receipt in the deal chat to move it to Checked."
      : buying.paid_at
        ? "We paid for it. Get the piece and check it, then send the receipt in the deal chat."
        : buying.refused_at
          ? "We can't pay that shop. Find another one, buy it yourself and we pay you back, or end the deal with no mark on your record. It's all in the deal chat."
          : "We pay for this one. Tell us where to buy it in the deal chat, and wait until we've paid.",
    checked: d.tooLate
      ? "Our team is checking your shipping receipt. If they asked for another one, send it in the deal chat. Then it shows as Shipped."
      : d.reviewing
      ? "Our team needs to approve your receipt first. Then you can ship it."
      : company && !buying.label_at && !buying.pack_at
        ? "Pack it, then send us the parcel's size, weight and where it ships from in the deal chat. We buy the shipping label, so don't pay for shipping yourself."
      : company && !buying.label_at
        ? "We're making your shipping label. We tell you when it's ready, so don't pay for shipping yourself."
        : company
          ? "Print the shipping label from your deal chat, put it on the parcel and send it. Then mark it as shipped."
          : "Ship it, then add the courier and the tracking number in the deal chat.",
    shipped: "Mark it as Delivered once it arrives.",
    delivered: `Nothing. The client confirms delivery, or the deal finishes by itself ${d.luxury ? 7 : 3} days after delivery.`,
  };
  const early = d.stage === "accepted" || d.stage === "sourcing";
  const shipped = d.stage === "shipped" || d.stage === "delivered";
  return [
    { q: "What do I do next?", a: onHold(d, "shopper") ?? next[d.stage as string] ?? "Open the deal chat to see its step." },
    ...(mine.length ? mine : early ? faq(SHOPPER_FAQ, "What counts as a receipt?") : []),
    ...(shipped || d.tooLate ? [] : faq(SHOPPER_FAQ, "Can I cancel a deal?")),
    ...paid,
  ];
}

const GENERAL: Record<SupportSide, Help[]> = {
  client: ["How fast will I get a quote?", "How do I follow my order?", "Can I cancel?", "When do I pay?"].flatMap((q) => faq(FAQ, q)),
  shopper: ["When do I get paid?", "How much can I charge?", "What counts as a receipt?", "How do I get vetted?"].flatMap((q) => faq(SHOPPER_FAQ, q)),
};

const DEAL_COLUMNS =
  "id, title, stage, reviewing, status, end_reason, courier, tracking, payout_hold, frozen_at, cancel_requested_at, escalated_at, escalation_done_at, created_at, pay_state, luxury, deal_buyers(buyer, paid_at, refused_at, label_at, pack_at)";

const stageOf = (d: Row) =>
  d.status === "active" ? (stageName(STAGE_KEYS.indexOf(d.stage), d.reviewing) ?? "Open") : d.status === "completed" ? "Finished" : "Cancelled";

// Everything the pop-up needs. null: signed out, or not a shopper.
// `about`: the deal it was opened from, in case it's an older one.
export async function getSupportStart(side: SupportSide, about: string | null): Promise<SupportStart | null> {
  const me = await getUserId();
  if (!me) return null;
  const supabase = await createClient();
  const mine = side === "client" ? "client_id" : "shopper_id";

  const [chat, recent, one, card] = await Promise.all([
    supabase.from("support_chats").select("id, read_id").eq("user_id", me).eq("side", side).maybeSingle(),
    supabase.from("deals").select(DEAL_COLUMNS).eq(mine, me).order("created_at", { ascending: false }).limit(20),
    about ? supabase.from("deals").select(DEAL_COLUMNS).eq(mine, me).eq("id", about).maybeSingle() : null,
    side === "shopper" ? supabase.from("shoppers").select("id").eq("id", me).maybeSingle() : null,
  ]);
  const failed = chat.error ?? recent.error ?? one?.error ?? card?.error;
  if (failed) throw new Error(failed.message);
  if (card && !card.data) return null;

  const rows: Row[] = [...(recent.data ?? [])];
  const asked = one?.data;
  if (asked && !rows.some((d) => d.id === asked.id)) rows.unshift(asked);
  rows.sort((a, b) => Number(b.status === "active") - Number(a.status === "active")); // the ones still running first
  const ids = rows.map((d) => d.id as string);
  const chatId = (chat.data?.id as string | undefined) ?? null;

  const [messages, reports, receipts] = await Promise.all([
    chatId ? supabase.from("support_messages").select(MESSAGE_COLUMNS).eq("chat_id", chatId).order("id", { ascending: false }).limit(200) : null,
    ids.length ? supabase.from("deal_reports").select("id, deal_id, case_no, kind, status").in("deal_id", ids) : null,
    side === "shopper" && ids.length
      ? supabase.from("deal_receipts").select("deal_id, status, note").in("deal_id", ids).order("created_at", { ascending: false })
      : null,
  ]);
  // sent, and our team looks at the shipping receipt before it shows as Shipped
  await Promise.all(
    rows.filter((d) => d.status === "active" && d.stage === "checked").map(async (d) => {
      d.tooLate = !!(await supabase.rpc("too_late_to_cancel", { p_deal: d.id })).data;
    }),
  );
  const broken = messages?.error ?? reports?.error ?? receipts?.error;
  if (broken) throw new Error(broken.message);
  const list = ((messages?.data ?? []) as SupportMessage[]).reverse(); // oldest first
  const cases = reports?.data ?? [];
  const sent = (receipts?.data ?? []) as Row[]; // newest first

  const label = (d: Row): [string, TopicLabel] => [d.id, { title: d.title, stage: stageOf(d) }];
  const labels: Record<string, TopicLabel> = { [NO_DEAL]: { title: "General", stage: "" }, ...Object.fromEntries(rows.map(label)) };
  const older = [...new Set(list.map((m) => m.deal_id).filter((id): id is string => !!id && !labels[id]))];
  if (older.length) {
    const { data } = await supabase.from("deals").select("id, title, stage, reviewing, status").in("id", older);
    Object.assign(labels, Object.fromEntries((data ?? []).map(label)));
  }

  return {
    me,
    chatId,
    readId: (chat.data?.read_id as number | undefined) ?? 0,
    messages: list,
    deals: rows.map((d) => {
      const active = d.status === "active";
      const shipped = d.stage === "shipped" || d.stage === "delivered";
      const open = cases.find((r) => r.deal_id === d.id && r.status === "open");
      return {
        id: d.id,
        title: d.title,
        status: stageOf(d),
        active,
        paused: !!onHold(d, side),
        canReport: side === "client" && active && shipped && !open,
        tried: cases.filter((r) => r.deal_id === d.id).map((r) => r.kind as string),
        case: open ? { id: open.id, no: Number(open.case_no) } : null,
        help: side === "client" ? clientHelp(d) : shopperHelp(d, sent.find((r) => r.deal_id === d.id)),
      };
    }),
    help: GENERAL[side],
    labels,
  };
}
