"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useSignInFirst } from "@/lib/sign-in-first";
import { createClient } from "@/lib/supabase/client";

const LOOKS = {
  button: "flex h-9 items-center justify-center gap-2 border border-line px-4 text-[12px] font-semibold text-heading",
  bar: "grid size-9 place-items-center text-[16px] text-heading", // the item page's top bar
  tile: "absolute -right-2 -top-2 z-20 grid size-8 place-items-center text-[13px] text-heading [text-shadow:0_0_3px_var(--bg)]", // on an item in a list
};

// Saves to your wishlist. Signed out: sign in first, then it's added when
// you come back (to the item's page). `look`: a full button, or just the heart.
export function WishlistButton({ itemId, saved: initial, look = "button" }: { itemId: string; saved: boolean; look?: keyof typeof LOOKS }) {
  const back = useSearchParams().get("wish") === "1" && look !== "tile"; // back from sign in: finish adding it
  const [saved, setSaved] = useState(initial || back);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const signInFirst = useSignInFirst();
  const pathname = usePathname();
  const router = useRouter();

  const save = useCallback(
    async (on: boolean) => {
      const { data } = await createClient().auth.getSession();
      const me = data.session?.user.id;
      const list = createClient().from("wishlist");
      const { error } = !me
        ? { error: { code: "signed-out" } }
        : on
          ? await list.insert({ item_id: itemId })
          : await list.delete().eq("item_id", itemId).eq("user_id", me);
      const ok = !error || (on && error.code === "23505"); // already on it is fine
      setSaved(ok ? on : !on);
      setFailed(!ok);
    },
    [itemId],
  );

  useEffect(() => {
    if (!back) return;
    router.replace(pathname, { scroll: false }); // tidy the address
    // eslint-disable-next-line react-hooks/set-state-in-effect
    save(true);
  }, [back, pathname, router, save]);

  return (
    <>
      <button
        type="button"
        aria-pressed={saved}
        disabled={busy}
        onClick={async () => {
          if (!(await signInFirst(`/p/${itemId}?wish=1`))) return;
          setBusy(true);
          setSaved(!saved);
          await save(!saved);
          setBusy(false);
        }}
        aria-label={look === "button" ? undefined : saved ? "On your wishlist" : "Add to wishlist"}
        className={LOOKS[look]}
      >
        <span aria-hidden="true">{saved ? "♥" : "♡"}</span>
        {look === "button" && (saved ? "On your wishlist" : "Add to wishlist")}
      </button>
      {failed && (
        <p role="alert" className={look === "button" ? "text-[11px] text-down" : "sr-only"}>
          Couldn&apos;t save. Try again.
        </p>
      )}
    </>
  );
}
