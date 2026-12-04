"use client";

import Link from "next/link";
import { useEffect, useState, type RefObject } from "react";
import { SEARCH_ITEMS, SEARCH_SUGGESTIONS, WORLDS } from "@/lib/sample-data";
import { ProductCard } from "./ProductCard";

const RECENTS_KEY = "swag-recent-searches";

function readRecents(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENTS_KEY) ?? "[]");
  } catch {
    return [];
  }
}

function saveRecents(list: string[]) {
  try {
    localStorage.setItem(RECENTS_KEY, JSON.stringify(list));
  } catch {}
}

type Props = { open: boolean; inputRef: RefObject<HTMLInputElement | null>; onClose: () => void };

// Phone search pop-up. It never leaves the page: results show right here
// as you type. Recent searches sit just above the keyboard, with Clear.
// The menu is hidden while this is open and comes back when it closes.
export function SearchPanel({ open, inputRef, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [recents, setRecents] = useState<string[]>([]);
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);

  // load recents each time the panel opens
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setRecents(readRecents());
  }

  // fit the panel to the part of the screen the keyboard leaves free,
  // so the recents row sits right on top of the keyboard
  useEffect(() => {
    if (!open) return;
    const vv = window.visualViewport;
    const fit = () => setBox(vv ? { top: vv.offsetTop, height: vv.height } : null);
    fit();
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
      document.body.style.overflow = prev;
    };
  }, [open]);

  function remember(term: string) {
    const t = term.trim();
    if (!t) return;
    const next = [t, ...recents.filter((r) => r.toLowerCase() !== t.toLowerCase())].slice(0, 8);
    setRecents(next);
    saveRecents(next);
  }

  function use(term: string) {
    setQuery(term);
    remember(term);
    inputRef.current?.focus();
  }

  const q = query.trim().toLowerCase();
  const results = q
    ? SEARCH_ITEMS.filter((item) => {
        const world = WORLDS.find((w) => w.id === item.world)?.label ?? "";
        return `${item.brand} ${item.name} ${world}`.toLowerCase().includes(q);
      })
    : [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search"
      className={`fixed inset-x-0 z-50 flex-col bg-bg md:hidden ${open ? "flex" : "hidden"}`}
      style={box ? { top: box.top, height: box.height } : { top: 0, bottom: 0 }}
    >
      {/* search field and X */}
      <div className="flex items-center gap-2 px-4 pb-3" style={{ paddingTop: "calc(12px + env(safe-area-inset-top, 0px))" }}>
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            remember(query);
            inputRef.current?.blur();
          }}
          className="flex h-10 flex-1 items-center gap-2 bg-dock-field px-3.5 text-white"
        >
          <span aria-hidden="true" className="text-white/60">⌕</span>
          <input
            ref={inputRef}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            aria-label="Search"
            value={query}
            placeholder="Search"
            onChange={(e) => setQuery(e.target.value)}
            className="h-full w-full min-w-0 bg-transparent outline-none placeholder:text-white/55"
          />
        </form>
        <button
          type="button"
          onClick={() => {
            inputRef.current?.blur();
            onClose();
          }}
          aria-label="Close search"
          className="grid size-10 flex-none place-items-center text-[22px] leading-none text-heading"
        >
          ×
        </button>
      </div>

      {/* results, or suggestions in a grid */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {q ? (
          <>
            <p className="pb-2 text-[11px] font-medium uppercase text-text">
              {results.length} {results.length === 1 ? "piece" : "pieces"}
            </p>
            {results.length > 0 && (
              <div
                className="grid grid-cols-2 gap-2.5 [&>article]:h-auto [&>article]:w-auto"
                onClick={() => remember(query)}
              >
                {results.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
            )}
            <Link
              href={`/request?q=${encodeURIComponent(query.trim())}`}
              onClick={() => remember(query)}
              className="mt-3 flex items-center justify-between bg-card p-3 text-card-text"
            >
              <span>
                <b className="block text-[12.5px]">Can&apos;t find it?</b>
                <small className="text-[11px] text-card-muted">Ask a vetted shopper for “{query.trim()}”.</small>
              </span>
              <span className="font-bold text-card-heading" aria-hidden="true">›</span>
            </Link>
          </>
        ) : (
          <>
            <p className="pb-2 text-[11px] font-medium uppercase text-text">Popular</p>
            <div className="grid grid-cols-2 gap-2">
              {SEARCH_SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => use(s)}
                  className="flex h-16 items-end bg-surface p-2.5 text-left text-[12.5px] font-semibold leading-tight text-surface-text"
                >
                  {s}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* recent searches, right above the keyboard */}
      {recents.length > 0 && (
        <div className="flex items-center gap-2 border-t border-line bg-bg py-2 pl-4">
          <div className="no-scrollbar flex min-w-0 flex-1 gap-1.5 overflow-x-auto">
            {recents.map((r) => (
              <button
                key={r}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => use(r)}
                className="h-7 flex-none border border-line px-2.5 text-[11.5px] text-heading"
              >
                {r}
              </button>
            ))}
          </div>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setRecents([]);
              saveRecents([]);
            }}
            className="h-7 flex-none px-4 text-[11.5px] font-medium text-text underline-offset-2 hover:underline"
          >
            Clear recent
          </button>
        </div>
      )}
    </div>
  );
}
