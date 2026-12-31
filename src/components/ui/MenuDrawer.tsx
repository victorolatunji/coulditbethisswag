"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { inHomeApp } from "@/lib/home-screen";
import { MENU_FEATURED, MENU_HELP, MENU_SMALL, SOCIALS } from "@/lib/menu";

// The hamburger: opens a panel from the left with everything that isn't
// in the main menu (how it works, become a shopper, help, FAQ, socials,
// policies).
export function MenuDrawer({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  // close when the page changes
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  // Esc closes; the page behind doesn't scroll while it's open
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        aria-label="Open menu"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className={`grid size-8 flex-none place-items-center rounded-full text-heading hover:bg-white/10 ${className}`}
      >
        <svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true">
          <path
            d="M3 6h14M3 10h14M3 14h9"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      </button>

      {open &&
        createPortal(
          <div className="fixed inset-0 z-[60]">
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setOpen(false)}
              className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
            />
            <nav
              aria-label="More"
              className="absolute inset-y-2 left-2 flex w-[min(320px,calc(100vw-48px))] flex-col overflow-hidden bg-dock text-white shadow-[0_18px_40px_rgba(0,0,0,0.5)]"
              style={{ paddingTop: "var(--safe-top)" }}
            >
              <div className="flex items-center justify-between px-5 pb-2 pt-4">
                <span className="font-display text-[13px]">Menu</span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close menu"
                  className="grid size-8 place-items-center rounded-full bg-white/10 text-[14px] leading-none"
                >
                  ×
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-5">
                {/* the big three, as tiles */}
                <div className="grid grid-cols-2 gap-2 pt-2">
                  {MENU_FEATURED.map((l, i) => (
                    <Link
                      key={l.href}
                      href={l.href}
                      // the home screen app has no tabs, so it opens in place there
                      // (that page has a way back)
                      target={l.newTab && !inHomeApp() ? "_blank" : undefined}
                      className={`flex justify-between bg-white p-3 text-cobalt ${i === 2 ? "col-span-2 h-12 flex-row items-center" : "min-h-[72px] flex-col"}`}
                    >
                      <b className="text-[11px] leading-tight">{l.label}</b>
                      <small className="text-[10px] text-cobalt/70">{l.blurb}</small>
                    </Link>
                  ))}
                </div>

                {/* help */}
                <p className="pb-1 pt-5 text-[10px] font-medium uppercase text-white/50">Help</p>
                <ul className="border-t border-white/10">
                  {MENU_HELP.map((l) => (
                    <li key={l.href}>
                      <Link
                        href={l.href}
                        aria-current={pathname === l.href ? "page" : undefined}
                        className="flex items-center justify-between border-b border-white/10 py-2.5 text-[11px] hover:text-white/70"
                      >
                        {l.label}
                        <span aria-hidden="true" className="text-white/40">›</span>
                      </Link>
                    </li>
                  ))}
                </ul>

                {/* follow us */}
                {SOCIALS.length > 0 && <p className="pb-2 pt-5 text-[10px] font-medium uppercase text-white/50">Follow us</p>}
                <ul className="grid grid-cols-4 gap-2">
                  {SOCIALS.map((s) => (
                    <li key={s.label}>
                      <a
                        href={s.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`${s.label} (opens in a new tab)`}
                        className="flex h-10 items-center justify-center bg-white/10 hover:bg-white/15"
                      >
                        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="currentColor">
                          <path d={s.icon} />
                        </svg>
                      </a>
                    </li>
                  ))}
                </ul>
                {SOCIALS.length > 0 && <p className="pt-2 text-[10px] text-white/45">@coulditbethis.com</p>}

                {/* the small print */}
                <ul className="flex flex-wrap gap-x-4 gap-y-1 pt-5 text-[11px] text-white/55">
                  {MENU_SMALL.map((l) => (
                    <li key={l.href}>
                      <Link href={l.href} className="hover:text-white">
                        {l.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </nav>
          </div>,
          // on the page itself, so the header's blur can't clip it
          document.body,
        )}
    </>
  );
}
