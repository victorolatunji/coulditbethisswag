import { createClient } from "@/lib/supabase/client";

// An item opened from a search counts towards the Heat Chart (signed-in
// people only, once a day). Quiet on purpose: it never holds up the page.
export async function countSearch(itemId: string) {
  const supabase = createClient();
  const { data } = await supabase.auth.getSession();
  if (data.session) await supabase.rpc("count_item_search", { p_item: itemId });
}
