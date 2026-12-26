"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { QuestionMark } from "@/components/brand/Wordmark";
import { CountBadge } from "./CountBadge";
import { hasSearch, SHOPPER_ITEMS, softBlur, type OwnItem } from "./nav-items";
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
export function BottomNav({ shopper, own: brought }: { shopper?: boolean; own?: OwnItem[] }) {
  const pathname = usePathname();
  type Item = { href: string; label: string; isRequest?: boolean; count?: OwnItem["count"] };
  const own: Item[] | null = brought ?? (shopper ? SHOPPER_ITEMS : null); // the shopper side's items, or the page's own
  const showSearch = hasSearch(pathname) && !own;
  const links: Item[] = own ? own.filter((i) => !i.isRequest) : LINKS;
  const request: Item = own ? own.find((i) => i.isRequest)! : { href: "/request", label: "Request" };
  const blur = softBlur(pathname);
  const [searchOpen, setSearchOpen] = useState(false);
  const [boxHidden, setBoxHidden] = useState(false);
  const panelInput = useRef<HTMLInputElement>(null);

  // close the search when the page changes
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setSearchOpen(false);
    setBoxHidden(false);
  }

  // reading on (swipe up, page moves down): the search field folds away.
  // going back (swipe down, page moves up): it comes back. Phones bounce
  // at the top and bottom of a page, so the bounce is ignored, and a
  // small travel is needed before it changes, so it doesn't flicker.
  useEffect(() => {
    let last = window.scrollY;
    let travel = 0;
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const y = Math.min(Math.max(window.scrollY, 0), Math.max(max, 0));
      const d = y - last;
      last = y;
      if (d === 0) return;
      travel = Math.sign(d) === Math.sign(travel) ? travel + d : d;
      if (y < 40) setBoxHidden(false);
      else if (travel > 12) setBoxHidden(true);
      else if (travel < -12) setBoxHidden(false);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // typing in a box: the phone keyboard is up, so the menu steps aside
  // (otherwise iPhones lift it over the form, leaving a big gap)
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const isField = (el: EventTarget | null) =>
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement ||
      (el instanceof HTMLInputElement && !["checkbox", "radio", "button", "submit", "file", "range"].includes(el.type));
    const onIn = (e: FocusEvent) => {
      if (isField(e.target)) setTyping(true);
    };
    // focus moving straight to another box fires out, then in: wait a beat
    const onOut = () => setTimeout(() => setTyping(isField(document.activeElement)), 0);
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => {
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
    };
  }, []);

  function openSearch() {
    // open and focus in the same tap, so the phone keyboard comes up straight away
    flushSync(() => setSearchOpen(true));
    panelInput.current?.focus();
  }

  // chats have their own send box at the bottom, and an item its Request
  // bar, so the menu steps aside. Also on the bank form: it's Stripe's, so we
  // can't tell when someone is typing in it.
  if (pathname.startsWith("/chats/") || pathname.startsWith("/shopper/chats/") || pathname.startsWith("/p/") || pathname === "/shopper/profile/paid") return null;

  const item = ({ href, label, count }: Item) => {
    const active = pathname === href;
    return (
      <li key={href}>
        <Link
          href={href}
          aria-current={active ? "page" : undefined}
          className={`relative grid h-11 min-w-11 place-items-center uppercase ${active ? "text-white" : "text-white/50"}`}
        >
          {label}
          <CountBadge href={href} count={count} className="-right-2.5 top-0.5" />
        </Link>
      </li>
    );
  };

  return (
    <>
      <SearchPanel open={searchOpen} inputRef={panelInput} onClose={() => setSearchOpen(false)} />

      {!searchOpen && !typing && (
        <div className="md:hidden">
          {/* the fade: words blur and disappear as they reach the menu */}
          <div
            aria-hidden="true"
            className={`pointer-events-none fixed inset-x-0 bottom-0 z-30 ${blur ? "backdrop-blur-[2px]" : ""}`}
            style={{
              height: `calc(${showSearch && !boxHidden ? 110 : 68}px + env(safe-area-inset-bottom, 0px))`,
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
              <div
                className={`overflow-hidden px-2 transition-all duration-200 ${boxHidden ? "max-h-0 pt-0 opacity-0" : "max-h-14 pt-2 opacity-100"}`}
              >
                <button
                  type="button"
                  onClick={openSearch}
                  aria-label="Search"
                  tabIndex={boxHidden ? -1 : 0}
                  className="flex h-9 w-full items-center gap-2 rounded-[14px] bg-dock-field px-3.5 text-left text-[11px] text-white/60"
                >
                  <span aria-hidden="true">⌕</span> Search
                </button>
              </div>
            )}
            <nav aria-label="Main" className="px-2">
              <ul className="flex h-11 items-center justify-around text-[10px] font-medium">
                {item(links[0])}
                {item(links[1])}
                <li>
                  <Link
                    href={request.href}
                    aria-label={brought ? request.label : shopper ? "Requests to quote" : "Request a piece"}
                    className="relative grid size-8 place-items-center rounded-full bg-white text-cobalt"
                  >
                    <QuestionMark size={16} />
                    <CountBadge href={request.href} count={request.count} className="-right-1.5 -top-1.5" />
                  </Link>
                </li>
                {item(links[2])}
                {item(links[3])}
              </ul>
            </nav>
          </div>
        </div>
      )}
    </>
  );
}
