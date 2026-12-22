"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useSignInFirst } from "@/lib/sign-in-first";
import { createClient } from "@/lib/supabase/client";

// Saves to your wishlist. Signed out: sign in first, then it's added when
// you come back.
export function WishlistButton({ itemId, saved: initial }: { itemId: string; saved: boolean }) {
  const back = useSearchParams().get("wish") === "1"; // back from sign in: finish adding it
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
          if (!(await signInFirst(`${pathname}?wish=1`))) return;
          setBusy(true);
          setSaved(!saved);
          await save(!saved);
          setBusy(false);
        }}
        className="flex h-11 items-center justify-center gap-2 border border-line px-4 text-[13px] font-semibold text-heading"
      >
        <span aria-hidden="true">{saved ? "♥" : "♡"}</span>
        {saved ? "On your wishlist" : "Add to wishlist"}
      </button>
      {failed && (
        <p role="alert" className="text-[12px] text-down">
          Couldn&apos;t save. Try again.
        </p>
      )}
    </>
  );
}
