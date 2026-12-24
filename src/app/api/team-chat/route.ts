import { getSupportStart } from "@/lib/support-server";

// What the chat with our team needs when it opens: this person's own chat,
// their deals and the automatic answers. The database's rules decide what
// they can read.
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const side = q.get("side");
  const deal = q.get("deal");
  if ((side !== "client" && side !== "shopper") || (deal && !/^[0-9a-f-]{36}$/i.test(deal))) return Response.json({ ok: false }, { status: 400 });
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const start = await getSupportStart(side, deal);
    return start ? Response.json(start, { headers }) : Response.json({ ok: false }, { status: 401, headers });
  } catch (e) {
    console.error("team chat", (e as Error).message);
    return Response.json({ ok: false }, { status: 500, headers });
  }
}
