import { createClient } from "@/lib/supabase/server";

// Keeps the free database awake: Supabase pauses it after about a week with
// too little activity. Vercel opens this address three times a day (see
// vercel.json). It reads one published item, the same thing any visitor can.
export async function GET() {
  const supabase = await createClient();
  const { error } = await supabase.from("items").select("id").eq("state", "published").limit(1);
  if (error) console.error("keep-alive", error.message); // shows in Vercel's logs
  return Response.json({ ok: !error }, { status: error ? 500 : 200, headers: { "Cache-Control": "no-store" } });
}
