"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { WordmarkHorizontal } from "@/components/brand/Wordmark";
import { MenuDrawer } from "./MenuDrawer";

// The wordmark only shows where it matters: Home and Me.
const WORDMARK_PAGES = ["/", "/me"];

// Phone only: menu, wordmark (Home and Me) and profile. It stays at the
// top while you scroll; the page softly blurs and fades as it slides under.
export function PhoneHeader() {
  const pathname = usePathname();
  const showWordmark = WORDMARK_PAGES.includes(pathname);

  return (
    <header
      className="sticky top-0 z-40 md:hidden"
      style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
    >
      {/* the blur: a deep band under the bar. The page goes soft and
          fades as it scrolls up into it, strongest at the very top. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -bottom-16 backdrop-blur-[6px]"
        style={{
          maskImage: "linear-gradient(to bottom, black 45%, transparent)",
          WebkitMaskImage: "linear-gradient(to bottom, black 45%, transparent)",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -bottom-16 backdrop-blur-[14px]"
        style={{
          background: "linear-gradient(to bottom, var(--bg) 30%, color-mix(in srgb, var(--bg) 55%, transparent) 60%, transparent)",
          maskImage: "linear-gradient(to bottom, black 30%, transparent 70%)",
          WebkitMaskImage: "linear-gradient(to bottom, black 30%, transparent 70%)",
        }}
      />
      <div className="relative flex h-[52px] items-center gap-2 px-3">
        <MenuDrawer />
        {showWordmark && (
          <Link href="/" aria-label="Home">
            <WordmarkHorizontal width={160} />
          </Link>
        )}
        <Link
          href="/me"
          aria-label="Your profile"
          className="ml-auto grid size-8 place-items-center rounded-full bg-surface text-[11px] font-bold text-surface-text"
        >
          ME
        </Link>
      </div>
    </header>
  );
}
