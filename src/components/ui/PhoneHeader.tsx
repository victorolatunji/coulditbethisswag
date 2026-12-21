"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { WordmarkHorizontal } from "@/components/brand/Wordmark";
import { MenuDrawer } from "./MenuDrawer";
import { softBlur } from "./nav-items";

// The wordmark only shows where it matters: Home and Profile.
const WORDMARK_PAGES = ["/", "/me", "/shopper", "/shopper/profile", "/admin"];

// Phone only. Home: the ☰ menu and the wordmark, with a light blur under
// the bar once you scroll. Profile: the wordmark. Every other page: just a
// strip behind the phone's status bar with a thin colour fade, so the page
// itself starts right at the top.
export function PhoneHeader({ shopper, admin }: { shopper?: boolean; admin?: boolean }) {
  const pathname = usePathname();
  const isHome = pathname === "/" && !shopper && !admin;
  const showWordmark = WORDMARK_PAGES.includes(pathname);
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
      style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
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
        <div className="relative flex h-[52px] items-center gap-2 px-3">
          {isHome && <MenuDrawer />}
          {showWordmark && (
            <Link href={admin ? "/admin" : shopper ? "/shopper" : "/"} aria-label="Home" className={isHome ? "" : "pl-1"}>
              <WordmarkHorizontal width={160} />
            </Link>
          )}
        </div>
      )}
    </header>
  );
}
