"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { QuestionMark } from "@/components/brand/Wordmark";

const ITEMS = [
  { href: "/", label: "Home" },
  { href: "/heat", label: "Heat" },
  { href: "/request", label: "Request", isRequest: true },
  { href: "/orders", label: "Orders" },
  { href: "/me", label: "Me" },
];

// Floating dock: search field on top, nav below, "?" request button in the middle.
export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-2.5 z-40 mx-auto max-w-[460px] rounded-[26px] bg-dock px-2 pb-2 pt-2 shadow-[0_10px_24px_rgba(0,0,0,0.35)]"
      style={{ bottom: "calc(12px + env(safe-area-inset-bottom, 0px))" }}
    >
      <Link
        href="/request"
        className="flex h-10 items-center gap-2 rounded-full bg-dock-field px-3.5 text-[13px] text-white/70"
      >
        <span aria-hidden="true">⌕</span> Name it…
      </Link>
      <ul className="flex items-center justify-around pt-2 text-[11px] font-medium">
        {ITEMS.map((item) => {
          const active = pathname === item.href;
          if (item.isRequest) {
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-label="Request a piece"
                  className="-mt-0.5 grid size-[40px] place-items-center rounded-full bg-white text-cobalt shadow-[0_0_0_3px_var(--dock),0_0_0_4.5px_rgba(255,255,255,0.5)]"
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
