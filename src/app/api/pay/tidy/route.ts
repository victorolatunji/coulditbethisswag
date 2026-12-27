import { moveMoney } from "@/lib/money";
import { paymentsOn } from "@/lib/payments";

// Sends what's due at Stripe: card holds to drop, refunds, and shoppers'
// pay. Called by the database and after a step in the app. What is due comes
// from the database, so a call from anyone else can't do anything extra.
export async function POST() {
  if (!paymentsOn()) return Response.json({ ok: false }, { status: 503 });
  try {
    await moveMoney();
    return Response.json({ ok: true });
  } catch (e) {
    console.error("tidy payments", (e as Error).message);
    return Response.json({ ok: false }, { status: 500 });
  }
}
