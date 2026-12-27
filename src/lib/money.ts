import "server-only";
import type Stripe from "stripe";
import { dropHolds, isTest } from "@/lib/payments";
import { getStripe } from "@/lib/stripe";
import { createServiceClient } from "@/lib/supabase/service";

// Sends money at Stripe: refunds to clients, pay to shoppers, and pay taken
// back after a refund. What is owed, and when, is worked out in the database
// (plan_money, in the refunds migration). This only carries it out.

// one move, ready to send
type Move = {
  id: string;
  kind: "refund" | "payout" | "take_back";
  cents: number;
  tries: number; // before this one
  payment: string;
  deal: string | null;
  title: string | null;
  intent: string;
  charge: string;
  account: string | null; // payout: the shopper's account at Stripe
  transfer: string | null; // take_back: the payout it comes from
};

// Tried before, and the answer got lost? Then it may be there already.
// Look for it before sending again.
async function already(m: Move): Promise<string | null> {
  if (!m.tries) return null;
  const stripe = getStripe();
  const mine = (x: { metadata?: Stripe.Metadata | null }) => x.metadata?.move === m.id;
  const list =
    m.kind === "refund"
      ? await stripe.refunds.list({ payment_intent: m.intent, limit: 100 })
      : m.kind === "payout"
        ? await stripe.transfers.list({ transfer_group: m.payment, limit: 100 })
        : await stripe.transfers.listReversals(m.transfer!, { limit: 100 });
  return (list.data as { id: string; metadata?: Stripe.Metadata | null }[]).find(mine)?.id ?? null;
}

async function send(m: Move): Promise<string> {
  const stripe = getStripe();
  const metadata = { move: m.id, payment: m.payment, ...(m.deal && { deal: m.deal }) };
  const once = { idempotencyKey: `move/${m.id}/${m.tries}` }; // a new one each try: Stripe repeats an old "no" for a day
  if (m.kind === "refund") {
    return (await stripe.refunds.create({ payment_intent: m.intent, amount: m.cents, metadata }, once)).id;
  }
  if (m.kind === "payout") {
    const transfer = await stripe.transfers.create(
      {
        amount: m.cents,
        currency: "cad",
        destination: m.account!,
        source_transaction: m.charge, // goes as soon as the client's own money is ready, never before
        transfer_group: m.payment,
        description: m.title ?? undefined,
        metadata,
      },
      once,
    );
    return transfer.id;
  }
  return (await stripe.transfers.createReversal(m.transfer!, { amount: m.cents, metadata }, once)).id;
}

// Everything that's due: holds to drop, then the moves. The database keeps
// the list, so what fails is tried again.
export async function moveMoney() {
  await dropHolds();
  const db = createServiceClient();
  const { data: due, error } = await db.rpc("due_moves", { p_test: isTest() });
  if (error) throw new Error(error.message);
  for (const id of (due ?? []) as string[]) {
    const { data: move, error } = await db.rpc("take_move", { p_id: id });
    if (error) console.error("take move", error.message);
    if (!move) continue; // can't go yet, or another call has it
    let sent: string | null = null;
    let problem: string | null = null;
    try {
      sent = (await already(move as Move)) ?? (await send(move as Move));
    } catch (e) {
      problem = (e as Error).message;
      console.error("send money", id, problem);
    }
    const saved = await db.rpc("move_result", { p_id: id, p_stripe: sent, p_problem: problem });
    if (saved.error) console.error("save money", id, saved.error.message);
  }
}

// Stripe told us something about a refund: write down how every refund of
// that payment is now
export async function noteRefunds(intent: string | { id: string } | null) {
  const id = typeof intent === "string" ? intent : intent?.id;
  if (!id) return;
  const { data } = await getStripe().refunds.list({ payment_intent: id, limit: 100 });
  for (const r of data) {
    const { error } = await createServiceClient().rpc("refund_seen", {
      p_intent: id,
      p_refund: r.id,
      p_amount: r.amount / 100,
      p_failed: r.status === "failed" || r.status === "canceled",
      p_move: r.metadata?.move ?? null,
    });
    if (error) throw new Error(error.message);
  }
}

// the client went to their bank, or the bank decided
export async function noteDispute(d: Stripe.Dispute) {
  if (d.status.startsWith("warning")) return; // only a question from the bank: no money has moved
  const { error } = await createServiceClient().rpc("dispute_seen", {
    p_charge: typeof d.charge === "string" ? d.charge : d.charge.id,
    p_dispute: d.id,
    p_amount: d.amount / 100,
    p_state: d.status === "won" || d.status === "lost" ? d.status : "open",
  });
  if (error) throw new Error(error.message);
}

export async function noteBankNo(account: string | undefined) {
  if (!account) return;
  const { error } = await createServiceClient().rpc("bank_said_no", { p_account: account });
  if (error) throw new Error(error.message);
}
