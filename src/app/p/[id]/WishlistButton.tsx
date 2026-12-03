"use client";

import { useState } from "react";

// Saves to the wishlist. Local only for now; saves to Supabase with accounts.
export function WishlistButton({ saved: initial }: { saved: boolean }) {
  const [saved, setSaved] = useState(initial);
  return (
    <button
      type="button"
      aria-pressed={saved}
      onClick={() => setSaved((s) => !s)}
      className="flex h-11 items-center justify-center gap-2 border border-line px-4 text-[13px] font-semibold text-heading"
    >
      <span aria-hidden="true">{saved ? "♥" : "♡"}</span>
      {saved ? "On your wishlist" : "Add to wishlist"}
    </button>
  );
}
