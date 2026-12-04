"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { WordmarkHorizontal } from "@/components/brand/Wordmark";
import { MenuDrawer } from "./MenuDrawer";
import { plainFade } from "./nav-items";

// The wordmark only shows where it matters: Home and Me.
const WORDMARK_PAGES = ["/", "/me"];

// Phone only: the ☰ menu and the wordmark (Home and Profile). It stays at
// the top; once you scroll, the page softly blurs and fades as it slides
// under it. Profile is in the bottom menu, so it isn't repeated here.
export function PhoneHeader() {
  const pathname = usePathname();
  const showWordmark = WORDMARK_PAGES.includes(pathname);
  const plain = plainFade(pathname);

  // the blur only shows once the page has moved, so nothing is blurred at rest
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className="sticky top-0 z-40 bg-bg md:hidden"
      style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
    >
      {/* the blur: a deep band under the bar. The page goes soft and
          fades as it scrolls up into it, strongest at the very top. */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 -bottom-16 transition-opacity duration-200 ${plain ? "hidden" : "backdrop-blur-[6px]"} ${scrolled ? "opacity-100" : "opacity-0"}`}
        style={{
          maskImage: "linear-gradient(to bottom, black 45%, transparent)",
          WebkitMaskImage: "linear-gradient(to bottom, black 45%, transparent)",
        }}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 -bottom-16 ${plain ? "" : "backdrop-blur-[14px]"} transition-opacity duration-200 ${scrolled ? "opacity-100" : "opacity-0"}`}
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
      </div>
    </header>
  );
}
