"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { WishlistButton } from "./WishlistButton";

// Phone only: the item page's top bar, with back, share and the heart
export function ItemBar({ itemId, name, saved }: { itemId: string; name: string; saved: boolean }) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = `${location.origin}/p/${itemId}`;
    try {
      if (navigator.share) return await navigator.share({ title: name, url });
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {} // closed the share box: nothing to do
  }

  return (
    <div className="sticky top-[var(--safe-top)] z-40 flex h-11 items-center bg-bg px-2 text-heading before:absolute before:inset-x-0 before:bottom-full before:h-[var(--safe-top)] before:bg-bg md:hidden">
      <button type="button" aria-label="Back" onClick={() => (history.length > 1 ? router.back() : router.push("/search"))} className="grid size-9 place-items-center">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="M10 3 5 8l5 5" />
        </svg>
      </button>
      <span className="ml-auto flex items-center">
        <span role="status" className="text-[11px]">{copied && "Link copied"}</span>
        <button type="button" aria-label="Share" onClick={share} className="grid size-9 place-items-center">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
            <path d="M8 10V2M5 4.5 8 1.8l3 2.7M4.5 7H3v7h10V7h-1.5" />
          </svg>
        </button>
        <WishlistButton itemId={itemId} saved={saved} look="bar" />
      </span>
    </div>
  );
}
