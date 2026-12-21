"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useSignInFirst } from "@/lib/sign-in-first";

// Saves to the wishlist. Signed out: sign in first, then it's added when you
// come back. Local only for now; saves to Supabase with accounts.
export function WishlistButton({ saved: initial }: { saved: boolean }) {
  const params = useSearchParams();
  const back = params.get("wish") === "1"; // back from sign in: finish adding it
  const [saved, setSaved] = useState(initial || back);
  const signInFirst = useSignInFirst();
  const pathname = usePathname();
  const router = useRouter();

  // tidy the address once it's added
  useEffect(() => {
    if (back) router.replace(pathname, { scroll: false });
  }, [back, pathname, router]);

  return (
    <button
      type="button"
      aria-pressed={saved}
      onClick={async () => {
        if (!(await signInFirst(`${pathname}?wish=1`))) return;
        setSaved((s) => !s);
      }}
      className="flex h-11 items-center justify-center gap-2 border border-line px-4 text-[13px] font-semibold text-heading"
    >
      <span aria-hidden="true">{saved ? "♥" : "♡"}</span>
      {saved ? "On your wishlist" : "Add to wishlist"}
    </button>
  );
}
