"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { WordmarkHorizontal } from "@/components/brand/Wordmark";
import { MenuDrawer } from "./MenuDrawer";
import { softBlur } from "./nav-items";

// The wordmark only shows where it matters: Home and Profile.
const WORDMARK_PAGES = ["/", "/me", "/shopper", "/shopper/profile"];

// Phone only. Home: the ☰ menu and the wordmark, with a light blur under
// the bar once you scroll. Profile: the wordmark. Every other page: just a
// strip behind the phone's status bar with a thin colour fade, so the page
// itself starts right at the top.
export function PhoneHeader({ shopper, home }: { shopper?: boolean; home?: string }) {
  const pathname = usePathname();
  const isHome = pathname === "/" && !shopper && !home;
  const showWordmark = WORDMARK_PAGES.includes(pathname) || pathname === home;
  const blur = softBlur(pathname);

  // the fade only shows once the page has moved, so nothing is covered at rest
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
      // pages without the bar start their title right under this strip, so
      // they get a little more room, clear of the iPhone's blur (only where
      // the app draws under the status bar; 0 everywhere else)
      style={{
        paddingTop:
          isHome || showWordmark ? "var(--safe-top)" : "calc(var(--safe-top) + min(env(safe-area-inset-top, 0px), 8px))",
      }}
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-full transition-opacity duration-200 ${blur ? "h-6 backdrop-blur-[3px]" : "h-3"} ${scrolled ? "opacity-100" : "opacity-0"}`}
        style={{
          background: "linear-gradient(to bottom, var(--bg), transparent)",
          maskImage: "linear-gradient(to bottom, black, transparent)",
          WebkitMaskImage: "linear-gradient(to bottom, black, transparent)",
        }}
      />
      {(isHome || showWordmark) && (
        <div className="relative flex h-11 items-center px-3">
          {isHome && <MenuDrawer className="-ml-1" />}
          {showWordmark && (
            <Link href={home ?? (shopper ? "/shopper" : "/")} aria-label="Home" className="flex h-11 items-center pr-3">
              <WordmarkHorizontal width={96} />
            </Link>
          )}
        </div>
      )}
    </header>
  );
}
