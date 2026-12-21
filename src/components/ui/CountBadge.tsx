"use client";

import { BADGE_FOR, useBadges } from "@/lib/badges";

// The red circled number on a menu link (nothing when it's 0)
export function CountBadge({ href, className = "" }: { href: string; className?: string }) {
  const counts = useBadges();
  const key = BADGE_FOR[href];
  const n = key ? (counts[key] ?? 0) : 0;
  if (n <= 0) return null;
  return (
    <span
      aria-label={`${n} new`}
      className={`pointer-events-none absolute grid h-[17px] min-w-[17px] place-items-center rounded-full bg-[#E5262B] px-1 text-[10px] font-bold leading-none text-white ${className}`}
    >
      {n > 9 ? "9+" : n}
    </span>
  );
}
