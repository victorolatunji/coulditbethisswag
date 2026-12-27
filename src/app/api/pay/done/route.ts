import { moveMoney } from "@/lib/money";
import { finishPayment, originOf, paymentsOn } from "@/lib/payments";

// Back from Stripe's pay page: start the deal and open its chat.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const session = url.searchParams.get("session_id") ?? "";
  const go = (path: string) => Response.redirect(new URL(path, originOf(request)), 303);
  if (!paymentsOn() || !/^cs_[A-Za-z0-9_]+$/.test(session)) return go("/orders");
  try {
    const { deal, done } = await finishPayment(session);
    if (done && !deal) await moveMoney().catch((e) => console.error("send back", (e as Error).message)); // it ended meanwhile: straight back
    return go(deal ? `/chats/${deal}` : done ? "/orders?pay=back" : "/orders");
  } catch (e) {
    // Stripe also tells us directly, so the deal still opens in a moment
    console.error("pay done", (e as Error).message);
    return go("/orders?pay=soon");
  }
}
