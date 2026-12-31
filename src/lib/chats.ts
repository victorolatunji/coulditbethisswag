// Deal chats. When a client accepts a shopper's quote, a chat opens for
// that deal, named after it, with the deal summary pinned on top. It
// closes when the deal ends (finished, cancelled or refunded); its history
// is kept for admins.
// A client can have at most 5 open chats (the database enforces this).
// Everything is read from Supabase; see src/lib/deals.ts.

export const MAX_CHATS = 5;

// the stages as the database names them, and how the app shows them
export const STAGE_KEYS = ["accepted", "sourcing", "checked", "shipped", "delivered"] as const;
export const DEAL_STAGES = ["Accepted", "Sourcing", "Checked", "Shipped", "Delivered"] as const;
// its name on screen. Checked is Checking while our team reviews the receipt.
// Checking too when our team has stopped the deal to look at it (`held`), at any step.
export const stageName = (stage: number, reviewing: boolean, held = false) => (held || (stage === 2 && reviewing) ? "Checking" : DEAL_STAGES[stage]);
export type StageKey = (typeof STAGE_KEYS)[number];

export type ChatMessage = {
  id: number;
  sender_id: string | null;
  kind: "user" | "system";
  body: string;
  created_at: string;
};

// a deal chat, as the chat screen needs it
export type DealChat = {
  id: string;
  title: string; // the deal summary, used as the chat name
  stage: number; // index in DEAL_STAGES
  status: "active" | "completed" | "cancelled" | "refunded";
  myRole: "client" | "shopper";
  me: string; // my user id
  other: { id: string; name: string; city: string | null; photo: string | null };
  details: { label: string; value: string; note?: string }[];
  // the piece: our own item photo (a cut-out), or the client's request photo
  picture: { src: string; cutOut: boolean } | null;
  rated: boolean; // has the client rated this deal yet
  cancelRequest: string | null; // a client's pending cancel request (its reason)
  cancelRequestedAt: string | null; // when it was sent (the shopper has 24 hours)
  bought: boolean; // the piece is bought: a cancel request with no answer goes to our team
  requestedThisStage: boolean; // one cancel request per stage
  declined: boolean; // the shopper declined the last request
  review: "none" | "waiting" | "done"; // the client asked our team to review a decline
  endReason: string | null; // why the deal ended
  deliveredAt: string | null; // when it was marked Delivered (auto-finish 3 days later)
  movedAt: string | null; // its last new stage (never started: cancelled 3 days later)
  tracking: { courier: string; number: string; url: string | null } | null; // once shipped
  // the shopper's newest receipt (the client never gets this)
  receipt: { status: "waiting" | "approved" | "again" | "strike"; note: string | null } | null;
  quoteCurrency: string;
  quotedItem: number | null; // the item price on the accepted quote
  // problems reported after Shipped, oldest first. One can be open at a time; they have their own pages (/cases).
  cases: { id: string; no: number; kind: string; status: "open" | "refunded" | "part_refunded" | "rejected"; decidedAt: string | null }[];
  payState: "held" | "paid" | null; // the client's card; null: a deal from before payments
  luxury: boolean; // charged at Accept, with its own timings
  startFrom: string | null; // Sourcing opens then
  // who pays for the item and shipping. Only the shopper gets this; "ask": they still have to pick.
  buyer: "shopper" | "company" | "ask" | null;
  reviewing: boolean; // at Checked, and our team hasn't approved the receipt yet
  slow: boolean; // the client waits over 2 days for that
  // our team stopped the deal to look at it. Once it's shipped only the shopper gets this: their pay waits.
  held: boolean;
  charged: string | null; // what the client paid, only for them
  // when CouldItBeThis pays for the item: where that stands. Only the shopper gets this.
  buying: {
    asked: boolean;
    where: string;
    call: string;
    link: string;
    price: number | null;
    paid: number | null; // what we paid the store
    canBuy: boolean;
    refused: string | null;
    needsParcel: boolean; // ready to ship: we need its size and weight for the label
    parcel: { l: number; w: number; h: number; kg: number; from: string } | null;
    quotedParcel: string | null; // the size they priced shipping for
    lastFrom: string | null; // where their last parcel shipped from
    needsLabel: boolean; // ready to ship, and we haven't made the label yet
    label: { courier: string; number: string; url: string | null } | null; // ours, to put on the parcel
  } | null;
  // the shopper asked for a new item price and the client hasn't answered: the deal waits
  newPrice: { old: number; price: number; why: string; at: string; proof: { url: string; pdf: boolean } | null; extra: { item: number; service: number; abroad: number; total: number } | null } | null;
  canAskPrice: boolean; // the shopper, once, before anyone bought it
  // proof of the shipping cost, to be paid back. null: not needed on this deal.
  shipReceipt: { status: "none" | "waiting" | "approved" | "again"; note: string | null; sent: { courier: string; number: string } | null } | null; // sent: shipped, and our team looks at the receipt before the client hears it
  tooLate: boolean; // can't be cancelled any more, though it doesn't show as Shipped yet
  messages: ChatMessage[];
};

// ------------------------------------------------------------------
// Cancelling and problems (the database checks all of this too; see
// supabase/migrations/20261217050000_cancel_rules.sql)
// ------------------------------------------------------------------
export type Choice = { id: string; label: string; outcome: string };

// client: Cancel (at Accepted) or Request cancel (Sourcing, Checked)
export const CLIENT_CANCEL_REASONS: Choice[] = [
  { id: "changed_mind", label: "Changed my mind", outcome: "" },
  { id: "found_elsewhere", label: "Found it elsewhere", outcome: "" },
  { id: "too_slow", label: "Taking too long", outcome: "" },
  { id: "other", label: "Other", outcome: "" },
];

// shopper: before Shipped
export const SHOPPER_CANCEL_REASONS: Choice[] = [
  {
    id: "cant_get",
    label: "I can't get it",
    outcome: "Client gets a full refund. Counts on your record.",
  },
  {
    id: "failed_auth",
    label: "It didn't pass my check",
    outcome: "Client gets a full refund. Doesn't count against you.",
  },
];

// shopper: declining a client's cancel request
export const DECLINE_REASONS: Choice[] = [
  { id: "already_bought", label: "Already bought, can't be returned", outcome: "" },
  { id: "already_checked", label: "Already checked and about to ship", outcome: "" },
  { id: "other", label: "Other", outcome: "" },
];

// client: after Shipped
export const PROBLEM_KINDS: Choice[] = [
  { id: "lost", label: "Lost in shipping", outcome: "Full refund once tracking confirms it's lost." },
  { id: "fake", label: "It's fake", outcome: "Full refund once the piece is sent back. The shopper is flagged." },
  {
    id: "not_as_described",
    label: "Not as described",
    outcome: "Full refund if you send it back, or a part refund if you keep it.",
  },
  { id: "changed_mind", label: "Changed my mind", outcome: "No refund: shipped deals are final." },
  { id: "other", label: "Something else", outcome: "Our team reviews it and decides." },
];

export const END_LABELS: Record<string, string> = {
  completed: "Finished",
  changed_mind: "Changed my mind",
  found_elsewhere: "Found it elsewhere",
  too_slow: "Taking too long",
  cant_get: "The shopper couldn't get it",
  failed_auth: "Didn't pass the shopper's check",
  lost: "Lost in shipping",
  fake: "Fake",
  not_as_described: "Not as described",
  other: "Other",
  admin: "Cancelled by our team",
  receipt: "Purchase not confirmed",
  not_started: "The shopper didn't start in time",
  price_changed: "The price changed",
};

export const ANSWER_HOURS = 24;

// "23h" / "45m" left to answer a cancel request
export function timeLeft(fromIso: string, hours: number) {
  const ms = new Date(fromIso).getTime() + hours * 36e5 - Date.now();
  if (ms <= 0) return "less than an hour";
  const h = Math.floor(ms / 36e5);
  return h >= 1 ? `${h}h` : `${Math.max(1, Math.round(ms / 6e4))}m`;
}

// days until the payment is confirmed and Sourcing opens, 0 when it's open
export function startsIn(chat: Pick<DealChat, "startFrom">) {
  return chat.startFrom ? Math.max(0, Math.ceil((new Date(chat.startFrom).getTime() - Date.now()) / 864e5)) : 0;
}

// the one rule line under the stage bar, for where the deal is now
export const autoFinishDays = (luxury: boolean) => (luxury ? 7 : 3);
export const REOPEN_HOURS = 48; // to reopen a case we decided
export const PRICE_DAYS = 3; // to answer a new price (luxury: no limit)
export const START_DAYS = 3; // to move an accepted deal to Sourcing

export function ruleLine(
  chat: Pick<DealChat, "stage" | "status" | "myRole" | "cancelRequest" | "cases" | "deliveredAt" | "movedAt" | "review" | "payState" | "luxury" | "startFrom" | "charged" | "reviewing" | "slow" | "held" | "receipt" | "buyer" | "buying" | "newPrice" | "shipReceipt" | "tooLate">,
) {
  if (chat.status !== "active") return chat.held ? "Your pay is on hold until our team is done checking." : "";
  if (chat.review === "waiting") return "Paused: our team is reviewing the cancel request.";
  if (chat.cases.some((c) => c.status === "open")) return "On hold while our team looks at the case.";
  if (chat.held) {
    if (chat.myRole === "client") return "Our team is checking it. Your money is safe.";
    return chat.stage >= 3 ? "Our team is checking this deal. Your pay waits until they're done." : "On hold: our team is checking this deal. Don't buy or ship anything.";
  }
  if (chat.stage === 4 && chat.deliveredAt) {
    // after a case, there are always 48 hours to reopen it
    const end = new Date(Math.max(new Date(chat.deliveredAt).getTime() + autoFinishDays(chat.luxury) * 864e5, ...chat.cases.map((c) => (c.decidedAt ? new Date(c.decidedAt).getTime() + REOPEN_HOURS * 36e5 : 0))));
    const left = Math.max(0, Math.ceil((end.getTime() - Date.now()) / 864e5));
    const when = left <= 0 ? "within the hour" : left === 1 ? "in 1 day" : `in ${left} days`;
    return chat.myRole === "client"
      ? `Finishes automatically ${when} unless you report a problem.`
      : `Finishes automatically ${when} unless the client reports a problem. Then you're paid.`;
  }
  if (chat.stage >= 3) return "Shipped: cancelling is closed. Problems can be reported.";
  if (chat.newPrice) {
    if (chat.myRole === "shopper") return "Paused: waiting for the client to answer the new price. Don't buy it yet.";
    if (chat.luxury) return "Paused until you answer the new price.";
    const left = Math.ceil((new Date(chat.newPrice.at).getTime() + PRICE_DAYS * 864e5 - Date.now()) / 864e5);
    return `Answer the new price ${left > 1 ? `within ${left} days` : "within a day"}, or the deal is cancelled with a full refund.`;
  }
  if (chat.cancelRequest) return "Paused: a cancel request is waiting for the shopper's answer.";
  if (chat.stage === 2 && chat.reviewing) {
    if (chat.myRole === "client") return chat.slow ? "This is taking a little longer. Your money is safe, and we'll update you." : "Our team is reviewing it before it ships.";
    if (chat.receipt?.status === "again") return "Our team needs another receipt before you can ship.";
    if (chat.receipt?.status === "strike") return "Send a new receipt before you ship.";
    return "Our team is reviewing your receipt. You can ship once it's approved.";
  }
  if (chat.stage === 0 && startsIn(chat) > 0) {
    const n = startsIn(chat);
    const when = `Sourcing opens in ${n === 1 ? "1 day" : `${n} days`}, once the payment is confirmed.`;
    return chat.myRole === "shopper" ? `Don't buy yet. ${when}` : `${when} Luxury pieces take longer.`;
  }
  if (chat.stage === 0 && chat.buyer === "ask") return "Pick who pays first. Then you can start sourcing.";
  if (chat.stage === 0 && chat.luxury) {
    return chat.myRole === "shopper" ? "Payment confirmed. You can start sourcing." : "You can cancel until Sourcing starts, minus the card fee.";
  }
  if (chat.stage === 0 && chat.myRole === "shopper" && chat.movedAt) {
    const left = Math.ceil((new Date(chat.movedAt).getTime() + START_DAYS * 864e5 - Date.now()) / 864e5);
    return `Move it to Sourcing ${left > 1 ? `within ${left} days` : "within a day"}, or the deal is cancelled.`;
  }
  if (chat.stage === 1 && chat.buyer === "company") {
    if (chat.buying?.refused) return "Pick another shop, or buy it yourself.";
    if (chat.buying?.paid) return "We paid for it. Get the piece, then send the receipt.";
    return chat.buying?.asked ? "We're paying the store. Don't pay yourself." : "We pay for this one. Tell us where to buy it, and don't pay yourself.";
  }
  if (chat.stage === 1 && chat.myRole === "shopper" && chat.luxury) return "Send your client a short update every week. Keep your receipt for our team.";
  if (chat.stage === 1 && chat.myRole === "shopper") return "Keep your receipt: our team needs it before Checked. Your client never sees it.";
  if (chat.stage === 2 && chat.buying?.needsParcel) return "Pack it and send us the size and weight. Don't pay for shipping yourself.";
  if (chat.stage === 2 && chat.buying?.needsLabel) return "We're making your shipping label. Don't pay for shipping yourself.";
  if (chat.stage === 2 && chat.buying?.label) return "Put our label on the parcel and send it. Then mark it as shipped.";
  if (chat.tooLate && chat.myRole === "shopper") {
    return chat.shipReceipt?.status === "again" ? "Your client gets the tracking once the receipt is approved." : "Our team is checking your shipping receipt. Then it shows as Shipped, and your client gets the tracking.";
  }
  if (chat.myRole === "shopper") return "You can cancel until it ships if you can't get it or it doesn't pass your check.";
  if (chat.stage === 0 && chat.payState === "held") return "Your card is held, not charged. You can cancel until Sourcing starts.";
  if (chat.stage === 0) return "You can cancel until Sourcing starts. Full refund.";
  if (chat.tooLate) return "Next step: shipping.";
  if (chat.luxury) {
    return `${chat.stage === 1 && chat.charged ? `Your card was charged ${chat.charged}. ` : ""}Luxury pieces take longer. Your shopper sends an update every week.`;
  }
  if (chat.stage === 1 && chat.charged) return `Your card was charged ${chat.charged}. Cancelling now needs the shopper to agree.`;
  return "Cancelling now needs the shopper to agree.";
}

// "10:05" today, "Mon 10:05" this week, "28 Nov" before that
export function chatTime(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return time;
  if (now.getTime() - d.getTime() < 6 * 864e5) return `${d.toLocaleDateString([], { weekday: "short" })} ${time}`;
  return d.toLocaleDateString([], { day: "numeric", month: "short" });
}

export function initials(name: string) {
  return name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}
