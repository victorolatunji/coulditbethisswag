"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { QuestionMark } from "@/components/brand/Wordmark";
import { NAV_ITEMS } from "./nav-items";
import { SearchBar } from "./SearchBar";
import { useScrollingDown } from "./useScrollingDown";

// Phone: one solid bar attached to the bottom edge (no floating gap, so
// nothing shows around it): live search on top, menu with the "?" below.
// Pages reserve its full height at the end (see AppShell), so no content
// is ever left hidden underneath. While you scroll down, the search row
// folds away to give more room; scroll up and it comes back.
export function BottomNav() {
  const pathname = usePathname();
  const scrollingDown = useScrollingDown();
  const tucked = scrollingDown && pathname !== "/search";

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-dock md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      <div className="mx-auto max-w-[480px] px-3">
        <div
          className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none ${
            tucked ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100"
          }`}
          inert={tucked}
        >
          <div className="overflow-hidden">
            <SearchBar className="mt-2.5" />
          </div>
        </div>
        <ul className="flex h-14 items-center justify-around text-[11px] font-medium">
          {NAV_ITEMS.filter((i) => !i.webOnly).map((item) => {
            const active = pathname === item.href;
            if (item.isRequest) {
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-label="Request a piece"
                    className="grid size-[42px] place-items-center rounded-full bg-white text-cobalt"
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
      </div>
    </nav>
  );
}
