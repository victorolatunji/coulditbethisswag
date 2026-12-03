import "server-only";
import Stripe from "stripe";

// Server-side Stripe client (Stripe Connect: clients pay the platform,
// shoppers are paid out after delivery). Never import this in client code.
let stripe: Stripe | null = null;

export function getStripe() {
  if (!process.env.STRIPE_SECRET_KEY) {
    throw new Error("STRIPE_SECRET_KEY is missing. Copy .env.example to .env.local and fill it in.");
  }
  stripe ??= new Stripe(process.env.STRIPE_SECRET_KEY);
  return stripe;
}
