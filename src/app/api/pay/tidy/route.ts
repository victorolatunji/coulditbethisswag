import { dropHolds, paymentsOn } from "@/lib/payments";

// Drops the card holds of deals that ended early. Called by the database and
// after a cancel. Which ones comes from the database, so a call from anyone
// else can't do anything that wasn't due.
export async function POST() {
  if (!paymentsOn()) return Response.json({ ok: false }, { status: 503 });
  try {
    await dropHolds();
    return Response.json({ ok: true });
  } catch (e) {
    console.error("tidy payments", (e as Error).message);
    return Response.json({ ok: false }, { status: 500 });
  }
}
