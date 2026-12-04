"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { QuestionMark } from "@/components/brand/Wordmark";
import { SearchPanel } from "./SearchPanel";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/heat", label: "Heat" },
  { href: "/orders", label: "Orders" },
  { href: "/me", label: "Me" },
];

// Pages where people browse, so the search box is offered there.
// Pages like Request, Orders and Me only show the menu.
function hasSearch(path: string) {
  return path === "/" || path === "/heat" || path === "/search" || path === "/shoppers" || path.startsWith("/p/");
}

// Phone only: a slim floating square panel at the bottom: the menu, with
// a search field on top of it on browsing pages. The search box slides away while
// you scroll down and comes back when you scroll up. A soft fade sits
// behind both, so words melt away as they reach the menu instead of
// running underneath it.
export function BottomNav() {
  const pathname = usePathname();
  const showSearch = hasSearch(pathname);
  const [searchOpen, setSearchOpen] = useState(false);
  const [boxHidden, setBoxHidden] = useState(false);
  const panelInput = useRef<HTMLInputElement>(null);

  // close the panel and show the box again when the page changes
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setSearchOpen(false);
    setBoxHidden(false);
  }

  // scroll down: hide the search box. scroll up: bring it back.
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 6) return;
      setBoxHidden(y > last && y > 40);
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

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

  const boxUp = showSearch && !boxHidden;

  return (
    <>
      <SearchPanel open={searchOpen} inputRef={panelInput} onClose={() => setSearchOpen(false)} />

      {!searchOpen && (
        <div className="md:hidden">
          {/* the fade: words blur and disappear as they reach the menu */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-x-0 bottom-0 z-30 backdrop-blur-[3px] transition-[height] duration-200"
            style={{
              height: `calc(${boxUp ? 150 : 92}px + env(safe-area-inset-bottom, 0px))`,
              background: "linear-gradient(to bottom, transparent, var(--bg) 62%)",
              maskImage: "linear-gradient(to bottom, transparent, black 45%)",
              WebkitMaskImage: "linear-gradient(to bottom, transparent, black 45%)",
            }}
          />

          <div
            className="fixed inset-x-2.5 z-40 mx-auto max-w-[460px] bg-dock shadow-[0_10px_24px_rgba(0,0,0,0.35)]"
            style={{ bottom: "calc(10px + env(safe-area-inset-bottom, 0px))" }}
          >
            {/* one floating panel: search field on top, menu below.
                The field folds away while you scroll down. */}
            {showSearch && (
              <div className={`overflow-hidden px-2.5 transition-all duration-200 ${boxUp ? "max-h-14 pt-2.5 opacity-100" : "max-h-0 pt-0 opacity-0"}`}>
                <button
                  type="button"
                  onClick={openSearch}
                  aria-label="Search"
                  tabIndex={boxUp ? 0 : -1}
                  className="flex h-11 w-full items-center gap-2 bg-dock-field px-3.5 text-left text-[13px] text-white/60"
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
