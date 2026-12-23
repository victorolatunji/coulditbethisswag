"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { QuestionMark, WordmarkHorizontal } from "@/components/brand/Wordmark";
import { useBadgeRefresher } from "@/lib/badges";
import { CountBadge } from "./CountBadge";
import { MenuDrawer } from "./MenuDrawer";
import { ADMIN_ITEMS, hasSearch, NAV_ITEMS, SHOPPER_ITEMS } from "./nav-items";
import { WebSearch } from "./WebSearch";

// Web (768px and up): a cobalt bar across the top (deep ink in dark mode),
// with the search (drop-down panel) and the "?" request button: cobalt "?" on a white circle.
// Search only on browsing pages. The bar stays fixed at the top.
export function TopNav({ shopper, admin }: { shopper?: boolean; admin?: boolean }) {
  const pathname = usePathname();
  const items = admin ? ADMIN_ITEMS : shopper ? SHOPPER_ITEMS : NAV_ITEMS;
  const home = admin ? "/admin" : shopper ? "/shopper" : "/";
  const client = !shopper && !admin;
  const links = items.filter((i) => !i.isRequest);
  const request = items.find((i) => i.isRequest)!;
  useBadgeRefresher(admin ? "admin" : shopper ? "shopper" : "client"); // red numbers (phone menu too)

  return (
    <header className="sticky top-0 z-40 hidden border-b border-line bg-bg/80 backdrop-blur-md md:block">
      <div className="mx-auto flex h-14 max-w-[1200px] items-center gap-4 px-6 lg:gap-8 lg:px-8">
        {/* the menu and the logo sit together at the left edge */}
        <div className="-ml-1 flex flex-none items-center">
          {pathname === "/" && client && <MenuDrawer className="-ml-1" />}
          <Link href={home} aria-label="Home">
            <WordmarkHorizontal width={140} />
          </Link>
        </div>
        <nav aria-label="Main">
          <ul className="flex items-center text-[11px] font-medium">
            {links.map((item) => {
              const active = pathname === item.href;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`relative px-2.5 py-2 uppercase lg:px-3 ${active ? "text-white" : "text-white/50 hover:text-white"}`}
                  >
                    {item.label}
                    <CountBadge href={item.href} className="-right-1.5 -top-1" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        {hasSearch(pathname) && client ? (
          <WebSearch className="ml-auto min-w-0 max-w-[380px] flex-1" />
        ) : (
          <span className="ml-auto" />
        )}
        <Link
          href={request.href}
          aria-label={admin ? "Reviews" : shopper ? "Requests to quote" : "Request a piece"}
          className="relative grid size-9 flex-none place-items-center rounded-full bg-white text-cobalt"
        >
          <QuestionMark size={16} />
          <CountBadge href={request.href} className="-right-1.5 -top-1.5" />
        </Link>
      </div>
    </header>
  );
}
