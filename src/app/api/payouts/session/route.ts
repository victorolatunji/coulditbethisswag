import { payoutSession, payoutShopper } from "@/lib/payouts";

// The key that lets Stripe's form open inside our page. Each works once.
export async function POST() {
  const { me, email, no } = await payoutShopper();
  if (!me) return no;
  try {
    return Response.json({ secret: await payoutSession(me, email) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("payout session", (e as Error).message);
    return Response.json({ error: "Couldn't open the form. Try again." }, { status: 502 });
  }
}
