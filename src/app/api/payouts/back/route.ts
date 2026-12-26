import { getUserId } from "@/lib/deals";
import { originOf, paymentsOn } from "@/lib/payments";
import { refreshPayout } from "@/lib/payouts";

// Back from Stripe, finished or saved for later: see how the account is now
export async function GET(request: Request) {
  const me = paymentsOn() ? await getUserId() : null;
  if (me) await refreshPayout(me).catch((e: Error) => console.error("payout account", e.message));
  return Response.redirect(new URL("/shopper/profile/paid", originOf(request)), 303);
}
