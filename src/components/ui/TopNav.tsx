"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { QuestionMark, WordmarkHorizontal } from "@/components/brand/Wordmark";
import { NAV_ITEMS } from "./nav-items";

// Web (768px and up): a cobalt bar across the top (deep ink in dark mode),
// with search and the "?" request button: cobalt "?" on a white circle.
export function TopNav() {
  const pathname = usePathname();
  const links = NAV_ITEMS.filter((i) => !i.isRequest);

  return (
    <header className="sticky top-0 z-40 hidden border-b border-line bg-bg md:block">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-4 px-6 lg:gap-8 lg:px-8">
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
                    className={`rounded-full px-2.5 py-2 uppercase lg:px-3 ${active ? "text-white" : "text-white/50 hover:text-white"}`}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <Link
          href="/search"
          className="ml-auto flex h-10 min-w-0 max-w-[300px] flex-1 items-center gap-2 rounded-full bg-dock-field px-4 text-[13px] text-white/70"
        >
          <span aria-hidden="true">⌕</span> Search pieces, brands, collabs
        </Link>
        <Link
          href="/request"
          aria-label="Request a piece"
          className="flex h-10 min-w-10 flex-none items-center justify-center gap-2 rounded-full bg-white text-[13px] font-semibold text-cobalt lg:pl-4 lg:pr-5"
        >
          <QuestionMark size={18} />
          <span className="hidden lg:inline">Request a piece</span>
        </Link>
      </div>
    </header>
  );
}
