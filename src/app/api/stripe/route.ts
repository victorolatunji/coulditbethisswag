import type Stripe from "stripe";
import { finishPayment, paymentsOn } from "@/lib/payments";
import { getStripe } from "@/lib/stripe";

// Stripe's own messages to us (the webhook). The pay page tells us too, but
// this one still comes when someone pays and closes their phone. The secret
// proves it's really Stripe.
export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !paymentsOn()) return Response.json({ ok: false }, { status: 503 });
  let event: Stripe.Event;
  try {
    event = await getStripe().webhooks.constructEventAsync(await request.text(), request.headers.get("stripe-signature") ?? "", secret);
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
  try {
    if (event.type === "checkout.session.completed") await finishPayment(event.data.object.id);
    return Response.json({ ok: true });
  } catch (e) {
    console.error("stripe message", event.type, (e as Error).message);
    return Response.json({ ok: false }, { status: 500 }); // Stripe tries again
  }
}
