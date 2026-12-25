import { openPayPage, originOf, paymentsOn } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";

// The client taps Pay: the database checks the quote and the price they
// saw, then they go to Stripe's pay page.
export async function POST(request: Request) {
  if (!paymentsOn()) return Response.json({ error: "Payments aren't open yet." }, { status: 503 });
  const { quote, total } = ((await request.json().catch(() => null)) ?? {}) as { quote?: unknown; total?: unknown };
  if (typeof quote !== "string" || !/^[0-9a-f-]{36}$/i.test(quote) || typeof total !== "number") {
    return Response.json({ error: "Try again." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { data, error } = await supabase.rpc("start_payment", { p_quote: quote, p_total: total });
  if (error || !data) return Response.json({ error: error?.message ?? "Try again." }, { status: 409 });
  try {
    return Response.json({ url: await openPayPage(data, originOf(request), auth.claims.email) });
  } catch (e) {
    console.error("pay page", (e as Error).message);
    return Response.json({ error: "Couldn't open the pay page. Try again." }, { status: 502 });
  }
}
