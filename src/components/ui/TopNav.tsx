"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { QuestionMark, WordmarkHorizontal } from "@/components/brand/Wordmark";
import { MenuDrawer } from "./MenuDrawer";
import { hasSearch, NAV_ITEMS, SHOPPER_ITEMS } from "./nav-items";
import { WebSearch } from "./WebSearch";

// Web (768px and up): a cobalt bar across the top (deep ink in dark mode),
// with the search (drop-down panel) and the "?" request button: cobalt "?" on a white circle.
// Search only on browsing pages. The bar stays fixed at the top.
export function TopNav({ shopper }: { shopper?: boolean }) {
  const pathname = usePathname();
  const items = shopper ? SHOPPER_ITEMS : NAV_ITEMS;
  const links = items.filter((i) => !i.isRequest);
  const request = items.find((i) => i.isRequest)!;

  return (
    <header className="sticky top-0 z-40 hidden border-b border-line bg-bg/80 backdrop-blur-md md:block">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-4 px-6 lg:gap-8 lg:px-8">
        {pathname === "/" && !shopper && <MenuDrawer className="-ml-2" />}
        <Link href={shopper ? "/shopper" : "/"} aria-label="Home" className="flex-none">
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
        {hasSearch(pathname) && !shopper ? (
          <WebSearch className="ml-auto min-w-0 max-w-[380px] flex-1" />
        ) : (
          <span className="ml-auto" />
        )}
        <Link
          href={request.href}
          aria-label={shopper ? "Requests to quote" : "Request a piece"}
          className="grid size-10 flex-none place-items-center rounded-full bg-white text-cobalt"
        >
          <QuestionMark size={18} />
        </Link>
      </div>
    </header>
  );
}
