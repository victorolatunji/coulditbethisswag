"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { QuestionMark } from "@/components/brand/Wordmark";
import { NAV_ITEMS } from "./nav-items";
import { SearchBar } from "./SearchBar";

// Phone: floating dock with the live search bar on top, nav below,
// and the "?" request button in the middle. Hidden from 768px up (see TopNav).
// Scrolling down tucks the search row away so it stops covering the page;
// scrolling up (or reaching the top) brings it back. On Search it stays open.
export function BottomNav() {
  const pathname = usePathname();
  const [compact, setCompact] = useState(false);
  const alwaysOpen = pathname === "/search";

  useEffect(() => {
    let lastY = window.scrollY;
    function onScroll() {
      const y = window.scrollY;
      if (Math.abs(y - lastY) < 8) return;
      setCompact(y > lastY && y > 80);
      lastY = y;
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const tucked = compact && !alwaysOpen;

  return (
    <nav
      aria-label="Main"
      onFocusCapture={() => setCompact(false)}
      className="fixed inset-x-2.5 z-40 mx-auto max-w-[460px] bg-dock px-2 pb-1.5 pt-2 shadow-[0_10px_24px_rgba(0,0,0,0.35)] md:hidden"
      style={{ bottom: "calc(10px + env(safe-area-inset-bottom, 0px))" }}
    >
      <div
        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none ${
          tucked ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100"
        }`}
        inert={tucked}
      >
        <div className="overflow-hidden">
          <SearchBar className="mb-1.5" />
        </div>
      </div>
      <ul className="flex items-center justify-around text-[11px] font-medium">
        {NAV_ITEMS.filter((i) => !i.webOnly).map((item) => {
          const active = pathname === item.href;
          if (item.isRequest) {
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-label="Request a piece"
                  className="-mt-0.5 grid size-[40px] place-items-center rounded-full bg-white text-cobalt"
                >
                  <QuestionMark size={20} />
                </Link>
              </li>
            );
          }
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`grid h-11 min-w-11 place-items-center uppercase ${active ? "text-white" : "text-white/50"}`}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
