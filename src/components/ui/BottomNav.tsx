"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { QuestionMark } from "@/components/brand/Wordmark";
import { NAV_ITEMS } from "./nav-items";
import { SearchBar } from "./SearchBar";

// Phone: floating dock with the live search bar on top, nav below,
// and the "?" request button in the middle. Hidden from 768px up (see TopNav).
export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-2.5 z-40 mx-auto max-w-[460px] bg-dock px-2 pb-2 pt-2 shadow-[0_10px_24px_rgba(0,0,0,0.35)] md:hidden"
      style={{ bottom: "calc(12px + env(safe-area-inset-bottom, 0px))" }}
    >
      <SearchBar />
      <ul className="flex items-center justify-around pt-2 text-[11px] font-medium">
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
