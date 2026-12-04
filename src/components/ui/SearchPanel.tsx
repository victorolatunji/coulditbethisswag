"use client";

import Link from "next/link";
import { useEffect, useState, type RefObject } from "react";
import { SEARCH_ITEMS, SEARCH_SUGGESTIONS, WORLDS, type SearchItem } from "@/lib/sample-data";
import { ProductArt } from "./ProductArt";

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

// popular tags: the suggested searches plus every brand we list
const POPULAR_TAGS = [...SEARCH_SUGGESTIONS, ...new Set(SEARCH_ITEMS.map((i) => i.brand))];

function matches(item: SearchItem, terms: string[]) {
  const world = WORLDS.find((w) => w.id === item.world)?.label ?? "";
  const text = `${item.brand} ${item.name} ${world}`.toLowerCase();
  return terms.every((t) => t.split(/\s+/).every((word) => text.includes(word)));
}

// A small square result: picture on the left, name on the right.
function MiniCard({ item, onOpen }: { item: SearchItem; onOpen: () => void }) {
  return (
    <Link href={`/p/${item.id}`} onClick={onOpen} className="flex h-[68px] items-center gap-2 bg-surface px-2 text-surface-text">
      <span className="grid h-12 w-14 flex-none place-items-center bg-plate">
        <ProductArt kind={item.art} width={46} />
      </span>
      <span className="line-clamp-3 text-[11.5px] font-medium leading-tight">{item.name}</span>
    </Link>
  );
}

type Props = { open: boolean; inputRef: RefObject<HTMLInputElement | null>; onClose: () => void };

// Phone search. A full screen of its own (nothing from the page shows
// through). Popular and Recent at the top, results in a grid, and the
// search field sits at the bottom, right on top of the keyboard.
// Press search on the keyboard and the words become a tag; keep typing
// to narrow it down. Never leaves the page until you tap a result.
export function SearchPanel({ open, inputRef, onClose }: Props) {
  const [text, setText] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tab, setTab] = useState<"popular" | "recent">("popular");
  const [recents, setRecents] = useState<string[]>([]);
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);

  // load recents each time it opens
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setRecents(readRecents());
  }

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

  function remember(term: string) {
    const t = term.trim();
    if (!t) return;
    const next = [t, ...recents.filter((r) => r.toLowerCase() !== t.toLowerCase())].slice(0, 10);
    setRecents(next);
    saveRecents(next);
  }

  function addTag(term: string) {
    const t = term.trim();
    if (!t) return;
    remember(t);
    if (!tags.some((x) => x.toLowerCase() === t.toLowerCase())) setTags([...tags, t]);
    setText("");
    inputRef.current?.focus();
  }

  const terms = [...tags, text].map((t) => t.trim().toLowerCase()).filter(Boolean);
  const searching = terms.length > 0;
  const results = searching ? SEARCH_ITEMS.filter((i) => matches(i, terms)) : SEARCH_ITEMS.slice(0, 6);
  const fullQuery = [...tags, text.trim()].filter(Boolean).join(" ");

  const tag = (label: string) => (
    <button
      key={label}
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => addTag(label)}
      className="h-8 flex-none border border-line px-3 text-[12px] text-heading"
    >
      {label}
    </button>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search"
      className={`fixed inset-0 z-50 bg-bg md:hidden ${open ? "block" : "hidden"}`}
    >
      <div className="absolute inset-x-0 flex flex-col" style={box ? { top: box.top, height: box.height } : { top: 0, bottom: 0 }}>
        {/* Popular / Recent, and close */}
        <div className="flex items-center gap-1.5 px-4 pb-3" style={{ paddingTop: "calc(12px + env(safe-area-inset-top, 0px))" }}>
          {(["popular", "recent"] as const).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={tab === t}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setTab(t)}
              className={`h-8 px-3.5 text-[12px] font-semibold capitalize ${tab === t ? "bg-accent text-accent-text" : "border border-line text-text"}`}
            >
              {t}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              inputRef.current?.blur();
              onClose();
            }}
            aria-label="Close search"
            className="ml-auto grid size-9 place-items-center rounded-full bg-dock text-[20px] leading-none text-white"
          >
            ×
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
          {/* tags */}
          {tab === "popular" ? (
            <div className="flex flex-wrap gap-1.5">{POPULAR_TAGS.map((t) => tag(t))}</div>
          ) : recents.length ? (
            <>
              <div className="flex flex-wrap gap-1.5">{recents.map((r) => tag(r))}</div>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setRecents([]);
                  saveRecents([]);
                }}
                className="mt-2 text-[11.5px] font-medium text-text underline underline-offset-2"
              >
                Clear recent
              </button>
            </>
          ) : (
            <p className="text-[12.5px] text-text">No recent searches yet.</p>
          )}

          {/* results */}
          <p className="pb-2 pt-5 text-[11px] font-medium uppercase text-text">
            {searching ? `${results.length} ${results.length === 1 ? "piece" : "pieces"}` : "Trending"}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {results.map((item) => (
              <MiniCard key={item.id} item={item} onOpen={() => remember(fullQuery)} />
            ))}
          </div>
          {searching && (
            <Link
              href={`/request?q=${encodeURIComponent(fullQuery)}`}
              onClick={() => remember(fullQuery)}
              className="mt-3 flex items-center justify-between bg-card p-3 text-card-text"
            >
              <span>
                <b className="block text-[12.5px]">Can&apos;t find it?</b>
                <small className="text-[11px] text-card-muted">Ask a vetted shopper for “{fullQuery}”.</small>
              </span>
              <span className="font-bold text-card-heading" aria-hidden="true">›</span>
            </Link>
          )}
        </div>

        {/* the search field, right on top of the keyboard */}
        <div className="border-t border-line bg-bg px-4 py-2.5">
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              addTag(text);
            }}
            className="flex h-11 items-center gap-1.5 bg-dock pl-2 pr-3 text-white"
          >
            {tags.map((t) => (
              <span key={t} className="flex h-7 flex-none items-center gap-1 bg-white pl-2.5 pr-1 text-[12px] font-medium text-cobalt">
                <span className="max-w-[110px] truncate">{t}</span>
                <button
                  type="button"
                  aria-label={`Remove ${t}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setTags(tags.filter((x) => x !== t))}
                  className="grid size-5 place-items-center text-[14px] leading-none"
                >
                  ×
                </button>
              </span>
            ))}
            <input
              ref={inputRef}
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              aria-label="Search"
              value={text}
              placeholder={tags.length ? "" : "Search"}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Backspace" && !text && tags.length) setTags(tags.slice(0, -1));
              }}
              className="h-full w-full min-w-0 bg-transparent pl-1 outline-none placeholder:text-white/55"
            />
            {(text || tags.length > 0) && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setText("");
                  setTags([]);
                }}
                className="flex-none text-[12px] text-white/60"
              >
                Clear
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
