"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

// Counts one view of the item, for the Heat Chart. The database decides what
// counts: once per person and day, no admins, no bots. Shows nothing, and
// stays quiet if it fails.
export function CountView({ itemId }: { itemId: string }) {
  useEffect(() => {
    // a glance that's gone in a second isn't a view
    const timer = setTimeout(() => {
      createClient().rpc("count_item_view", { p_item: itemId }).then();
    }, 1000);
    return () => clearTimeout(timer);
  }, [itemId]);
  return null;
}
