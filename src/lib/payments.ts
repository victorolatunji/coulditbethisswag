import "server-only";
import type Stripe from "stripe";
import { isAbroad, PAY_IN_CAD } from "@/lib/pay-words";
import { getStripe } from "@/lib/stripe";
import { createServiceClient } from "@/lib/supabase/service";

// Payments at Stripe, on the server. The rules (who can pay, what it costs,
// when a deal starts) are in the database: see the payments migration.
// Under the luxury price the card is held at Accept and charged when
// Sourcing starts; from it, the card is charged at Accept.

// are payments set up on this computer or server? If not, Accept works as
// it did before payments.
export const paymentsOn = () => !!process.env.STRIPE_SECRET_KEY && !!process.env.SUPABASE_SERVICE_ROLE_KEY;

// real or pretend cards, by the key in use
export const isTest = () => !process.env.STRIPE_SECRET_KEY!.includes("_live_");

// the address they're on: request.url can say localhost when a phone opens
// the app through this computer
export function originOf(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0] ?? url.protocol.replace(":", "");
  return `${proto}://${host}`;
}

type Started = {
  id: string;
  quote_id: string;
  item_price: number;
  shopper_fee: number;
  shipping: number;
  service_fee: number;
  international_fee: number;
  luxury: boolean;
  session_id: string | null;
  title: string;
  ship_to: string | null;
  deal?: string; // the difference for a new price, on a deal that's going already
};

const idOf = (x: string | { id: string } | null | undefined) => (typeof x === "string" ? x : (x?.id ?? null));

// The pay page at Stripe, for a payment the database just approved
export async function openPayPage(pay: Started, origin: string, email: string | undefined) {
  const stripe = getStripe();
  // came back and tapped Pay again: the same page, so nobody pays twice
  if (pay.session_id) {
    const old = await stripe.checkout.sessions.retrieve(pay.session_id);
    if (old.status === "open" && old.url) return old.url;
    if (old.status === "complete") return `${origin}/api/pay/done?session_id=${old.id}`;
  }

  const lines: [string, number][] = [
    [`${pay.deal ? "New price, the difference: " : ""}${pay.title}`.slice(0, 200), pay.item_price],
    ["Shopper's fee", pay.shopper_fee],
    ["Shipping", pay.shipping],
    ["Service fee", pay.service_fee],
    ["International fee", pay.international_fee],
  ];
  // the quote's shipping price is for the country on the request
  const code = pay.ship_to?.match(/, ([A-Z]{2})$/)?.[1] ?? "CA";
  const country = (code === "UK" ? "GB" : code) as Stripe.Checkout.SessionCreateParams.ShippingAddressCollection.AllowedCountry;

  const metadata = { payment: pay.id, ...(pay.deal && { extra: "yes" }) };
  const abroad = isAbroad(pay.ship_to) ? ` ${PAY_IN_CAD}` : "";
  const session = await stripe.checkout.sessions.create(
    {
      mode: "payment",
      allowed_payment_method_types: ["card"], // Apple Pay and Google Pay come with it
      adaptive_pricing: { enabled: false }, // everyone pays in Canadian dollars
      line_items: lines
        .filter(([, amount]) => Number(amount) > 0)
        .map(([name, amount]) => ({
          quantity: 1,
          price_data: { currency: "cad", unit_amount: Math.round(Number(amount) * 100), product_data: { name } },
        })),
      payment_intent_data: {
        capture_method: pay.luxury || pay.deal ? "automatic" : "manual",
        transfer_group: pay.id,
        metadata,
      },
      payment_method_options: { card: { request_three_d_secure: "any" } }, // the bank's own check, against stolen cards
      ...(!pay.deal && {
        shipping_address_collection: { allowed_countries: [country] },
        phone_number_collection: { enabled: true }, // couriers ask for one
      }),
      customer_email: email,
      client_reference_id: pay.id,
      metadata,
      custom_text: pay.deal
        ? { submit: { message: `You're charged now, and your shopper carries on.${abroad}` } }
        : {
            shipping_address: { message: "Only shared with your shopper when it's ready to ship." },
            submit: {
              message:
                (pay.luxury
                  ? "You're charged now. Your shopper starts once the payment is confirmed."
                  : "Your card is only held now. It's charged when your shopper starts sourcing.") + abroad,
            },
          },
      expires_at: Math.floor(Date.now() / 1000) + 31 * 60, // Stripe's shortest is 30 minutes
      success_url: `${origin}/api/pay/done?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}${pay.deal ? `/chats/${pay.deal}` : "/orders"}`,
    },
    // two quick taps make one page
    { idempotencyKey: `pay-page/${pay.id}/${pay.session_id ?? "first"}` },
  );
  const { error } = await createServiceClient().rpc("payment_session", { p_payment: pay.id, p_session: session.id });
  if (error) throw new Error(error.message);
  if (!session.url) throw new Error("Stripe gave no pay page");
  return session.url;
}

// what a charge cost us, and when its money is ready
async function chargeDetails(chargeId: string | null) {
  if (!chargeId) return null;
  const charge = await getStripe().charges.retrieve(chargeId, { expand: ["balance_transaction"] });
  const b = charge.balance_transaction as Stripe.BalanceTransaction | null;
  if (!b || typeof b === "string") throw new Error("Stripe is still working on the charge");
  return { id: charge.id, fee: b.fee / 100, readyAt: new Date(b.available_on * 1000).toISOString() };
}

// The pay page is finished: start the deal. Called when the client lands
// back here and again by Stripe's own message; the second time does nothing.
export async function finishPayment(sessionId: string): Promise<{ deal: string | null; done: boolean }> {
  const session = await getStripe().checkout.sessions.retrieve(sessionId, { expand: ["payment_intent"] });
  const intent = session.payment_intent as Stripe.PaymentIntent | null;
  const payment = session.metadata?.payment;
  if (!payment || !intent || typeof intent === "string") return { deal: null, done: false };
  if (intent.status !== "requires_capture" && intent.status !== "succeeded") {
    // dropped again already (the quote was gone), or not paid
    return { deal: null, done: intent.status === "canceled" };
  }

  const charge = intent.status === "succeeded" ? await chargeDetails(idOf(intent.latest_charge)) : null;
  const to = session.collected_information?.shipping_details;
  const paid = {
    p_payment: payment,
    p_session: session.id,
    p_intent: intent.id,
    p_cents: intent.amount,
    p_test: !session.livemode,
    p_charge: charge?.id ?? null,
    p_fee: charge?.fee ?? null,
    p_ready_at: charge?.readyAt ?? null,
  };
  const db = createServiceClient();
  const { data, error } = session.metadata?.extra
    ? await db.rpc("extra_done", paid) // the difference for a new price
    : await db.rpc("payment_done", {
        ...paid,
        p_address: to ? { name: to.name, phone: session.customer_details?.phone ?? null, ...to.address } : null,
      });
  if (error) throw new Error(error.message);
  if (!data) await dropHolds();
  return { deal: (data as string | null) ?? null, done: true };
}

// Sourcing starts: charge the held card. Safe to call twice. By its payment
// only when Stripe says it's charged already.
export async function chargeHeld(of: { deal: string } | { payment: string }) {
  const db = createServiceClient();
  const [column, id] = "deal" in of ? ["deal_id", of.deal] : ["id", of.payment];
  const { data: pay, error } = await db.from("payments").select("id, status, intent_id").eq(column, id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!pay || pay.status !== "held") return; // no payment on this deal, or charged already
  const stripe = getStripe();
  let intent = await stripe.paymentIntents.retrieve(pay.intent_id);
  if (intent.status === "requires_capture" && "deal" in of) {
    intent = await stripe.paymentIntents.capture(pay.intent_id, {}, { idempotencyKey: `charge/${pay.id}` });
  }
  if (intent.status !== "succeeded") throw new HoldGone();
  const charge = await chargeDetails(idOf(intent.latest_charge));
  if (!charge) throw new Error("Stripe is still working on the charge");
  const saved = await db.rpc("payment_charged", { p_payment: pay.id, p_charge: charge.id, p_fee: charge.fee, p_ready_at: charge.readyAt });
  if (saved.error) throw new Error(saved.error.message);
}
export class HoldGone extends Error {}

// Drop the holds of deals that ended before Sourcing. The database keeps the
// list, so what fails is tried again.
export async function dropHolds() {
  const db = createServiceClient();
  const { data, error } = await db
    .from("payments")
    .select("id, intent_id")
    .eq("todo", "release")
    .eq("status", "held")
    .eq("test", isTest())
    .order("updated_at") // the ones that failed go to the back
    .limit(20);
  if (error) throw new Error(error.message);
  for (const pay of data ?? []) {
    let problem: string | null = null;
    try {
      const intent = await getStripe().paymentIntents.retrieve(pay.intent_id);
      if (intent.status !== "canceled") await getStripe().paymentIntents.cancel(pay.intent_id);
    } catch (e) {
      problem = (e as Error).message;
      console.error("drop hold", problem);
    }
    await db.rpc("payment_released", { p_payment: pay.id, p_problem: problem });
  }
}
