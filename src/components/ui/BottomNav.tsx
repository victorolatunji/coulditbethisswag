"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { QuestionMark } from "@/components/brand/Wordmark";
import { hasSearch } from "./nav-items";
import { SearchPanel } from "./SearchPanel";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/heat", label: "Heat" },
  { href: "/orders", label: "Orders" },
  { href: "/me", label: "Profile" },
];

// Phone only: a floating rounded panel fixed at the bottom (it never
// scrolls away): the menu, with a search field on top of it on browsing
// pages. A soft fade sits
// behind both, so words melt away as they reach the menu instead of
// running underneath it.
export function BottomNav() {
  const pathname = usePathname();
  const showSearch = hasSearch(pathname);
  const [searchOpen, setSearchOpen] = useState(false);
  const panelInput = useRef<HTMLInputElement>(null);

  // close the search when the page changes
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setSearchOpen(false);
  }

  function openSearch() {
    // open and focus in the same tap, so the phone keyboard comes up straight away
    flushSync(() => setSearchOpen(true));
    panelInput.current?.focus();
  }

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
      <SearchPanel open={searchOpen} inputRef={panelInput} onClose={() => setSearchOpen(false)} />

      {!searchOpen && (
        <div className="md:hidden">
          {/* the fade: words blur and disappear as they reach the menu */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-x-0 bottom-0 z-30 backdrop-blur-[3px]"
            style={{
              height: `calc(${showSearch ? 150 : 92}px + env(safe-area-inset-bottom, 0px))`,
              background: "linear-gradient(to bottom, transparent, var(--bg) 62%)",
              maskImage: "linear-gradient(to bottom, transparent, black 45%)",
              WebkitMaskImage: "linear-gradient(to bottom, transparent, black 45%)",
            }}
          />

          <div
            className="fixed inset-x-2.5 z-40 mx-auto max-w-[460px] rounded-[22px] bg-dock shadow-[0_10px_24px_rgba(0,0,0,0.35)]"
            style={{ bottom: "calc(10px + env(safe-area-inset-bottom, 0px))" }}
          >
            {/* one floating panel: search field on top, menu below */}
            {showSearch && (
              <div className="px-2.5 pt-2.5">
                <button
                  type="button"
                  onClick={openSearch}
                  aria-label="Search"
                  className="flex h-11 w-full items-center gap-2 rounded-[14px] bg-dock-field px-3.5 text-left text-[13px] text-white/60"
                >
                  <span aria-hidden="true">⌕</span> Search
                </button>
              </div>
            )}
            <nav aria-label="Main" className="px-2">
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
                {item(LINKS[3].href, LINKS[3].label)}
              </ul>
            </nav>
          </div>
        </div>
      )}
    </>
  );
}
