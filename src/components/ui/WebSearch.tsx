"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SearchBody, SearchField, SearchTabs, useSearch } from "./search-core";

// Web top-bar search. Click the field and a panel drops down under it:
// Popular / Recent, tags, and results as you type. Same behaviour as the
// phone search screen, laid out for a big screen.
export function WebSearch({ className = "" }: { className?: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const s = useSearch(inputRef, open);

  // close when the page changes
  const pathname = usePathname();
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  // close when clicking anywhere outside
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const close = () => {
    setOpen(false);
    inputRef.current?.blur();
  };

  return (
    <div ref={boxRef} className={`relative ${className}`}>
      <SearchField
        s={s}
        inputRef={inputRef}
        className={`h-10 rounded-[12px] ${open ? "bg-dock" : "bg-dock-field"}`}
        onFocus={() => setOpen(true)}
        onEscape={close}
      />

      {open && (
        <div
          role="dialog"
          aria-label="Search"
          className="absolute right-0 top-full z-50 mt-2 flex overflow-hidden rounded-[18px] max-h-[min(640px,calc(100dvh-96px))] w-[min(620px,calc(100vw-48px))] flex-col border border-line bg-bg shadow-[0_18px_40px_rgba(0,0,0,0.45)]"
        >
          <div className="px-4 pb-3 pt-4">
            <SearchTabs
              s={s}
              end={
                <button
                  type="button"
                  onClick={close}
                  aria-label="Close search"
                  className="ml-auto grid size-8 place-items-center rounded-full bg-dock text-[18px] leading-none text-white"
                >
                  ×
                </button>
              }
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
            <SearchBody s={s} columns="grid-cols-3" onOpen={close} />
          </div>
          {s.searching && (
            <Link
              href={`/search?q=${encodeURIComponent(s.fullQuery)}`}
              onClick={() => {
                s.remember(s.fullQuery);
                close();
              }}
              className="flex h-11 flex-none items-center justify-center border-t border-line text-[12.5px] font-semibold text-heading hover:bg-dock"
            >
              See all results with filters
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
