"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { MENU_SECTIONS } from "@/lib/menu";

// The hamburger: opens a panel from the left with everything that isn't
// in the main menu (how it works, become a shopper, help, policies).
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
        className={`grid size-9 flex-none place-items-center rounded-full text-heading hover:bg-white/10 ${className}`}
      >
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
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
              className="absolute inset-y-2 left-2 flex w-[min(320px,calc(100vw-48px))] flex-col overflow-hidden rounded-[22px] bg-dock text-white shadow-[0_18px_40px_rgba(0,0,0,0.5)]"
              style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
            >
              <div className="flex items-center justify-between px-5 pb-2 pt-4">
                <span className="font-display text-[16px]">Menu</span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close menu"
                  className="grid size-9 place-items-center rounded-full bg-white/10 text-[20px] leading-none"
                >
                  ×
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6">
                {MENU_SECTIONS.map((section) => (
                  <div key={section.title} className="pt-4">
                    <p className="pb-1 text-[11px] font-medium uppercase text-white/50">
                      {section.title}
                    </p>
                    <ul>
                      {section.links.map((l) => (
                        <li key={l.href}>
                          <Link
                            href={l.href}
                            aria-current={
                              pathname === l.href ? "page" : undefined
                            }
                            className="flex items-center justify-between border-b border-white/10 py-2.5 text-[13.5px] hover:text-white/70"
                          >
                            {l.label}
                            <span aria-hidden="true" className="text-white/40">
                              ›
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </nav>
          </div>,
          // on the page itself, so the header's blur can't clip it
          document.body,
        )}
    </>
  );
}
