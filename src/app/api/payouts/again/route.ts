import { originOf } from "@/lib/payments";
import { payoutPage, payoutShopper } from "@/lib/payouts";

// Stripe sends them here when a link was used already or is too old: a new
// one, for whoever is signed in
export async function GET(request: Request) {
  const go = (to: string) => Response.redirect(new URL(to, originOf(request)), 303);
  const { me, email } = await payoutShopper();
  if (!me) return go("/shopper/profile");
  try {
    return go(await payoutPage(me, email, originOf(request)));
  } catch (e) {
    console.error("payout page", (e as Error).message);
    return go("/shopper/profile");
  }
}
