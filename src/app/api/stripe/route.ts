import type Stripe from "stripe";
import { moveMoney, noteBankNo, noteDispute, noteRefunds } from "@/lib/money";
import { chargeHeld, finishPayment, paymentsOn } from "@/lib/payments";
import { refreshAccount } from "@/lib/payouts";
import { getStripe } from "@/lib/stripe";

// Stripe's own messages to us (the webhook). The app hears most things right
// away by itself, but these still come when someone pays and closes their
// phone, when a bank answers days later, or when our own answer got lost.
// A secret proves it's really Stripe. There's one for each address set up at
// Stripe (ours, our shoppers' accounts, the newer account messages): all in
// STRIPE_WEBHOOK_SECRET, with commas between them. No secret: closed.
export async function POST(request: Request) {
  const secrets = (process.env.STRIPE_WEBHOOK_SECRET ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!secrets.length || !paymentsOn()) return Response.json({ ok: false }, { status: 503 });
  const body = await request.text();
  const signature = request.headers.get("stripe-signature") ?? "";
  const event = await open(body, signature, secrets);
  if (!event) return Response.json({ ok: false }, { status: 400 });
  try {
    await handle(event);
    return Response.json({ ok: true });
  } catch (e) {
    console.error("stripe message", event.type, (e as Error).message);
    return Response.json({ ok: false }, { status: 500 }); // Stripe tries again
  }
}

type Message = Stripe.Event | Stripe.V2.Core.EventNotification;

// the message, once one of our secrets fits its signature
async function open(body: string, signature: string, secrets: string[]): Promise<Message | null> {
  const stripe = getStripe();
  for (const secret of secrets) {
    try {
      // each of the two kinds has its own reader, and refuses the other
      return await stripe.webhooks.constructEventAsync(body, signature, secret);
    } catch {}
    try {
      return await stripe.parseEventNotificationAsync(body, signature, secret);
    } catch {}
  }
  return null;
}

async function handle(event: Message) {
  switch (event.type) {
    case "checkout.session.completed":
      await finishPayment(event.data.object.id);
      return;
    // charged, but our own answer got lost on the way
    case "payment_intent.succeeded": {
      const payment = event.data.object.metadata?.payment;
      if (payment) await chargeHeld({ payment });
      return;
    }
    case "charge.refunded":
      await noteRefunds(event.data.object.payment_intent);
      return;
    case "refund.created":
    case "refund.updated":
    case "refund.failed":
      await noteRefunds(event.data.object.payment_intent);
      return;
    case "charge.dispute.created":
    case "charge.dispute.updated":
    case "charge.dispute.closed":
      await noteDispute(event.data.object);
      return;
    // the shopper's own bank said no
    case "payout.failed":
      await noteBankNo(event.account);
      return;
    // a shopper's account changed: can it be paid now, or not any more?
    case "v2.core.account.updated":
    case "v2.core.account[requirements].updated":
    case "v2.core.account[configuration.recipient].updated":
    case "v2.core.account[configuration.recipient].capability_status_updated":
      if (await refreshAccount(event.related_object.id)) await moveMoney(); // money may be waiting for them
      return;
  }
}
