import { payoutShopper, refreshPayout } from "@/lib/payouts";

// Done with the form, or saved for later: see how the account is now
export async function POST() {
  const { me, no } = await payoutShopper();
  if (!me) return no;
  try {
    return Response.json(await refreshPayout(me.id));
  } catch (e) {
    console.error("payout account", (e as Error).message);
    return Response.json({ error: "Couldn't check. Refresh the page." }, { status: 502 });
  }
}
