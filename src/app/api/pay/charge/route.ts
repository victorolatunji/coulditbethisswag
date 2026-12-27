import { chargeHeld, HoldGone, paymentsOn } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";

// The shopper taps Mark as Sourcing: charge the client's held card first,
// then move the deal.
export async function POST(request: Request) {
  const { deal } = ((await request.json().catch(() => null)) ?? {}) as { deal?: unknown };
  if (typeof deal !== "string" || !/^[0-9a-f-]{36}$/i.test(deal)) return Response.json({ error: "Try again." }, { status: 400 });

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { data: d } = await supabase.from("deals").select("*").eq("id", deal).eq("shopper_id", auth.claims.sub).maybeSingle();
  if (!d || d.status !== "active" || d.stage !== "accepted") {
    return Response.json({ error: "This deal has changed. Refresh the page." }, { status: 409 });
  }

  if (d.frozen_at) return Response.json({ error: "Our team is checking this deal. Don't buy anything yet." }, { status: 409 });

  // never charge the client for a deal that can't start yet
  if (d.pay_state) {
    const { data: buying } = await supabase.from("deal_buyers").select("buyer").eq("deal_id", deal).maybeSingle();
    if (!buying) return Response.json({ error: "First pick who pays for the item. Refresh the page if you don't see it." }, { status: 409 });
  }

  if (d.pay_state === "held") {
    if (!paymentsOn()) return Response.json({ error: "Payments aren't open here yet." }, { status: 503 });
    try {
      await chargeHeld({ deal });
    } catch (e) {
      console.error("charge", (e as Error).message);
      return Response.json(
        {
          error:
            e instanceof HoldGone
              ? "The hold on the client's card has ended, so don't buy anything. Tap Report a problem to tell our team."
              : "Couldn't charge the client's card. Don't buy anything yet, and try again.",
        },
        { status: 502 },
      );
    }
  }
  const { error } = await supabase.rpc("set_deal_stage", { p_deal: deal, p_stage: "sourcing" });
  return error ? Response.json({ error: error.message }, { status: 409 }) : Response.json({ ok: true });
}
