import { originOf } from "@/lib/payments";
import { payoutPage, payoutShopper } from "@/lib/payouts";

// The shopper opens Stripe's own page: their payouts, or the form there
export async function POST(request: Request) {
  const { me, email, no } = await payoutShopper();
  if (!me) return no;
  try {
    return Response.json({ url: await payoutPage(me, email, originOf(request)) });
  } catch (e) {
    console.error("payout page", (e as Error).message);
    return Response.json({ error: "Couldn't open the page. Try again." }, { status: 502 });
  }
}
