"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { QuestionMark, WordmarkHorizontal } from "@/components/brand/Wordmark";
import { NAV_ITEMS } from "./nav-items";

// Desktop: the same dock as the phone, turned into a bar across the top.
// Same colours, same search field, same "?" request button.
export function TopNav() {
  const pathname = usePathname();
  const links = NAV_ITEMS.filter((i) => !i.isRequest);

  return (
    <header className="sticky top-0 z-40 hidden bg-dock lg:block">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-8 px-8">
        <Link href="/" aria-label="Home">
          <WordmarkHorizontal width={200} />
        </Link>
        <nav aria-label="Main">
          <ul className="flex items-center gap-1 text-[12px] font-medium">
            {links.map((item) => {
              const active = pathname === item.href;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`rounded-full px-3 py-2 uppercase ${active ? "text-white" : "text-white/50 hover:text-white"}`}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <Link
          href="/request"
          className="ml-auto flex h-10 w-[300px] items-center gap-2 rounded-full bg-dock-field px-4 text-[13px] text-white/70"
        >
          <span aria-hidden="true">⌕</span> Name it…
        </Link>
        <Link
          href="/request"
          className="flex h-10 items-center gap-2 rounded-full bg-white pl-2 pr-4 text-[13px] font-semibold text-cobalt"
        >
          <span className="grid size-7 place-items-center rounded-full bg-cobalt text-white">
            <QuestionMark size={14} />
          </span>
          Request a piece
        </Link>
      </div>
    </header>
  );
}
