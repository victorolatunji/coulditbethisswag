import { openPayPage, originOf, paymentsOn } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";

// The client accepts a new item price: they pay the difference on Stripe's
// pay page, and the deal carries on.
export async function POST(request: Request) {
  if (!paymentsOn()) return Response.json({ error: "Payments aren't open yet." }, { status: 503 });
  const { deal, total } = ((await request.json().catch(() => null)) ?? {}) as { deal?: unknown; total?: unknown };
  if (typeof deal !== "string" || !/^[0-9a-f-]{36}$/i.test(deal) || typeof total !== "number") {
    return Response.json({ error: "Try again." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { data, error } = await supabase.rpc("start_extra", { p_deal: deal, p_total: total });
  if (error || !data) return Response.json({ error: error?.message ?? "Try again." }, { status: 409 });
  try {
    return Response.json({ url: await openPayPage(data, originOf(request), auth.claims.email) });
  } catch (e) {
    console.error("pay page", (e as Error).message);
    return Response.json({ error: "Couldn't open the pay page. Try again." }, { status: 502 });
  }
}
