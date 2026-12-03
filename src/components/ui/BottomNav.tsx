"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { QuestionMark } from "@/components/brand/Wordmark";
import { SEARCH_SUGGESTIONS } from "@/lib/sample-data";
import { SearchBar } from "./SearchBar";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/heat", label: "Heat" },
  { href: "/orders", label: "Orders" },
];

// Phone: a slim floating square menu at the bottom (one row only, so it
// covers very little). Search is a button in it that pops a search panel
// up over the page; the profile lives in the top-right "ME" circle.
export function BottomNav() {
  const pathname = usePathname();
  const [searchOpen, setSearchOpen] = useState(false);

  // close the panel when the page changes
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setSearchOpen(false);
  }

  // stop the page behind from scrolling while the panel is open
  useEffect(() => {
    if (!searchOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [searchOpen]);

  const item = (href: string, label: string) => {
    const active = pathname === href;
    return (
      <li key={href}>
        <Link
          href={href}
          aria-current={active ? "page" : undefined}
          className={`grid h-11 min-w-11 place-items-center uppercase ${active ? "text-white" : "text-white/50"}`}
        >
          {label}
        </Link>
      </li>
    );
  };

  return (
    <>
      {searchOpen && (
        <div role="dialog" aria-modal="true" aria-label="Search" className="fixed inset-0 z-50 bg-bg md:hidden">
          <div className="flex items-center gap-2 px-4" style={{ paddingTop: "calc(12px + env(safe-area-inset-top, 0px))" }}>
            <SearchBar autoFocus className="flex-1" onDone={() => setSearchOpen(false)} />
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              className="h-10 px-1 text-[13px] font-medium text-heading"
            >
              Cancel
            </button>
          </div>
          <p className="px-4 pt-5 text-[11px] font-medium uppercase text-text">Popular</p>
          <ul className="px-4 pt-1">
            {SEARCH_SUGGESTIONS.map((s) => (
              <li key={s} className="border-b border-line">
                <Link href={`/search?q=${encodeURIComponent(s)}`} className="block py-2.5 text-[13px] text-heading">
                  {s}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <nav
        aria-label="Main"
        className="fixed inset-x-2.5 z-40 mx-auto max-w-[460px] bg-dock px-2 shadow-[0_10px_24px_rgba(0,0,0,0.35)] md:hidden"
        style={{ bottom: "calc(10px + env(safe-area-inset-bottom, 0px))" }}
      >
        <ul className="flex h-[52px] items-center justify-around text-[11px] font-medium">
          {item(LINKS[0].href, LINKS[0].label)}
          {item(LINKS[1].href, LINKS[1].label)}
          <li>
            <Link
              href="/request"
              aria-label="Request a piece"
              className="grid size-[40px] place-items-center rounded-full bg-white text-cobalt"
            >
              <QuestionMark size={20} />
            </Link>
          </li>
          {item(LINKS[2].href, LINKS[2].label)}
          <li>
            <button
              type="button"
              aria-label="Search"
              aria-expanded={searchOpen}
              onClick={() => setSearchOpen(true)}
              className={`grid h-11 min-w-11 place-items-center uppercase ${pathname === "/search" ? "text-white" : "text-white/50"}`}
            >
              Search
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}
