"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { QuestionMark, WordmarkHorizontal } from "@/components/brand/Wordmark";
import { MenuDrawer } from "./MenuDrawer";
import { hasSearch, NAV_ITEMS } from "./nav-items";
import { WebSearch } from "./WebSearch";

// Web (768px and up): a cobalt bar across the top (deep ink in dark mode),
// with the search (drop-down panel) and the "?" request button: cobalt "?" on a white circle.
// Like the phone: search only on browsing pages, and the bar slides away
// while you scroll down and comes back when you scroll up.
export function TopNav() {
  const pathname = usePathname();
  const links = NAV_ITEMS.filter((i) => !i.isRequest);
  const headerRef = useRef<HTMLElement>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 6) return;
      // stay put while someone is using the search in the bar
      const busy = headerRef.current?.contains(document.activeElement);
      setHidden(!busy && y > last && y > 80);
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      ref={headerRef}
      className={`sticky top-0 z-40 hidden border-b border-line bg-bg/80 backdrop-blur-md transition-transform duration-200 md:block ${hidden ? "-translate-y-full" : ""}`}
    >
      <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-4 px-6 lg:gap-8 lg:px-8">
        <MenuDrawer className="-ml-2" />
        <Link href="/" aria-label="Home" className="flex-none">
          <WordmarkHorizontal width={170} />
        </Link>
        <nav aria-label="Main">
          <ul className="flex items-center text-[12px] font-medium">
            {links.map((item) => {
              const active = pathname === item.href;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`px-2.5 py-2 uppercase lg:px-3 ${active ? "text-white" : "text-white/50 hover:text-white"}`}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        {hasSearch(pathname) ? (
          <WebSearch className="ml-auto min-w-0 max-w-[380px] flex-1" />
        ) : (
          <span className="ml-auto" />
        )}
        <Link
          href="/request"
          aria-label="Request a piece"
          className="grid size-10 flex-none place-items-center rounded-full bg-white text-cobalt"
        >
          <QuestionMark size={18} />
        </Link>
      </div>
    </header>
  );
}
