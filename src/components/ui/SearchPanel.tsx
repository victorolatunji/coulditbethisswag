"use client";

import { useEffect, useState, type RefObject } from "react";
import { SearchBody, SearchField, SearchTabs, useSearch } from "./search-core";

type Props = { open: boolean; inputRef: RefObject<HTMLInputElement | null>; onClose: () => void };

// Phone search. A full screen of its own (nothing from the page shows
// through). Popular and Recent at the top, results in a grid, and the
// search field sits at the bottom, right on top of the keyboard.
// Never leaves the page until you tap a result.
export function SearchPanel({ open, inputRef, onClose }: Props) {
  const s = useSearch(inputRef, open);
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);

  // Fit to the part of the screen the keyboard leaves free, and freeze the
  // page behind so it can't scroll (phones ignore overflow:hidden alone).
  useEffect(() => {
    if (!open) return;
    const vv = window.visualViewport;
    const fit = () => setBox(vv ? { top: vv.offsetTop, height: vv.height } : null);
    fit();
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);

    const y = window.scrollY;
    const body = document.body.style;
    const prev = { position: body.position, top: body.top, width: body.width, overflow: body.overflow };
    Object.assign(body, { position: "fixed", top: `-${y}px`, width: "100%", overflow: "hidden" });
    return () => {
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
      Object.assign(body, prev);
      window.scrollTo(0, y);
    };
  }, [open]);

  const close = () => {
    inputRef.current?.blur();
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search"
      className={`fixed inset-0 z-50 bg-bg md:hidden ${open ? "block" : "hidden"}`}
    >
      <div className="absolute inset-x-0 flex flex-col" style={box ? { top: box.top, height: box.height } : { top: 0, bottom: 0 }}>
        <div className="px-4 pb-3" style={{ paddingTop: "calc(12px + env(safe-area-inset-top, 0px))" }}>
          <SearchTabs
            s={s}
            end={
              <button
                type="button"
                onClick={close}
                aria-label="Close search"
                className="ml-auto grid size-9 place-items-center rounded-full bg-dock text-[20px] leading-none text-white"
              >
                ×
              </button>
            }
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
          <SearchBody s={s} />
        </div>

        {/* the search field, right on top of the keyboard */}
        <div className="border-t border-line bg-bg px-4 py-2.5">
          <SearchField s={s} inputRef={inputRef} className="h-11 rounded-[14px] bg-dock" />
        </div>
      </div>
    </div>
  );
}
