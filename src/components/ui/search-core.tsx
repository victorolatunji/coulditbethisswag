"use client";

import Link from "next/link";
import { useState, useSyncExternalStore, type RefObject } from "react";
import { countSearch } from "@/lib/count-search";
import { itemMatches, type Item } from "@/lib/items";
import { useLiveItems } from "@/lib/live-items";
import { AskCard } from "./AskCard";
import { ItemPhoto } from "./ItemPhoto";
import { SaveSearch } from "./SaveSearch";

// Shared search: used by the phone search screen (SearchPanel) and the
// web top-bar search (WebSearch), so both behave the same way.

/* ---------- recent searches, kept on this device ---------- */

const RECENTS_KEY = "swag-recent-searches";
const listeners = new Set<() => void>();
let cache: { raw: string | null; list: string[] } = { raw: null, list: [] };

function readRecents(): string[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(RECENTS_KEY);
  } catch {}
  if (raw !== cache.raw) {
    let list: string[] = [];
    try {
      list = JSON.parse(raw ?? "[]");
    } catch {}
    cache = { raw, list };
  }
  return cache.list;
}

function writeRecents(list: string[]) {
  try {
    localStorage.setItem(RECENTS_KEY, JSON.stringify(list));
  } catch {}
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

const NO_RECENTS: string[] = [];

/* ---------- search state ---------- */

// popular tags: the brands we list the most pieces from
function topBrands(items: Item[]) {
  const count = new Map<string, number>();
  for (const i of items) count.set(i.brand, (count.get(i.brand) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([brand]) => brand);
}

// `open`: the search is showing, so load the items
export function useSearch(inputRef: RefObject<HTMLInputElement | null>, open: boolean) {
  const { items, state } = useLiveItems(open);
  const [text, setText] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tab, setTab] = useState<"popular" | "recent">("popular");
  const recents = useSyncExternalStore(subscribe, readRecents, () => NO_RECENTS);

  function remember(term: string) {
    const t = term.trim();
    if (!t) return;
    writeRecents([t, ...recents.filter((r) => r.toLowerCase() !== t.toLowerCase())].slice(0, 10));
  }

  // Pressing search (or tapping a tag) turns the words into a tag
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
  const results = searching ? items.filter((i) => terms.every((t) => itemMatches(i, t))) : items.slice(0, 6);
  const fullQuery = [...tags, text.trim()].filter(Boolean).join(" ");

  return {
    text,
    setText,
    tags,
    setTags,
    tab,
    setTab,
    recents,
    clearRecents: () => writeRecents([]),
    remember,
    addTag,
    searching,
    results,
    brands: topBrands(items),
    state,
    fullQuery,
    reset: () => {
      setText("");
      setTags([]);
    },
  };
}

export type SearchState = ReturnType<typeof useSearch>;

/* ---------- pieces ---------- */

const keepFocus = (e: React.MouseEvent) => e.preventDefault();

// A small result: the piece on the left, its name on the right, no card.
function MiniCard({ item, onOpen }: { item: Item; onOpen: () => void }) {
  return (
    <Link
      href={`/p/${item.id}`}
      onClick={onOpen}
      className="group flex h-12 items-center gap-2.5 text-heading"
    >
      <ItemPhoto src={item.photos[0]} px={48} className="size-10 flex-none" />
      <span className="line-clamp-3 text-[11px] font-medium leading-tight group-hover:underline">{item.name}</span>
    </Link>
  );
}

// Popular / Recent tabs (the close button goes in `end`)
export function SearchTabs({ s, end }: { s: SearchState; end?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-1.5">
      {(["popular", "recent"] as const).map((t) => (
        <button
          key={t}
          type="button"
          aria-pressed={s.tab === t}
          onMouseDown={keepFocus}
          onClick={() => s.setTab(t)}
          className={`h-7 px-3 text-[11px] font-semibold capitalize ${s.tab === t ? "bg-accent text-accent-text" : "border border-line text-text hover:text-heading"}`}
        >
          {t}
        </button>
      ))}
      {end}
    </div>
  );
}

// Tags for the chosen tab, then results (or trending) and "Can't find it?"
export function SearchBody({ s, onOpen, columns = "grid-cols-2" }: { s: SearchState; onOpen?: () => void; columns?: string }) {
  const tag = (label: string) => (
    <button
      key={label}
      type="button"
      onMouseDown={keepFocus}
      onClick={() => s.addTag(label)}
      className="h-7 flex-none border border-line px-3 text-[11px] text-heading hover:border-heading"
    >
      {label}
    </button>
  );
  const open = () => {
    s.remember(s.fullQuery);
    onOpen?.();
  };

  return (
    <>
      {s.tab === "popular" ? (
        <div className="flex flex-wrap gap-1.5">{s.brands.map((t) => tag(t))}</div>
      ) : s.recents.length ? (
        <>
          <div className="flex flex-wrap gap-1.5">{s.recents.map((r) => tag(r))}</div>
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={s.clearRecents}
            className="mt-2 text-[11px] font-medium text-text underline underline-offset-2 hover:text-heading"
          >
            Clear recent
          </button>
        </>
      ) : (
        <p className="text-[12px] text-text">No recent searches yet.</p>
      )}

      <div className="flex items-baseline justify-between gap-3 pb-2 pt-5">
        <p className="text-[10px] font-medium uppercase text-text">
          {s.state === "loading"
            ? "Loading…"
            : s.state === "failed"
              ? "Couldn't load the pieces"
              : s.searching
                ? `${s.results.length} ${s.results.length === 1 ? "piece" : "pieces"}`
                : s.results.length
                  ? "New in"
                  : "Nothing listed yet"}
        </p>
        {s.searching && <SaveSearch key={s.fullQuery} query={s.fullQuery} />}
      </div>
      <div className={`grid gap-2 ${columns}`}>
        {s.results.map((item) => (
          <MiniCard
            key={item.id}
            item={item}
            onOpen={() => {
              if (s.searching) countSearch(item.id);
              open();
            }}
          />
        ))}
      </div>
      {s.searching && (
        <div onClick={open}>
          <AskCard href={`/request?q=${encodeURIComponent(s.fullQuery)}`} text={`Ask a shopper for “${s.fullQuery}”.`} className="mt-3 md:max-w-none" />
        </div>
      )}
    </>
  );
}

// The field: tags you've added, then what you're typing, then Clear.
export function SearchField({
  s,
  inputRef,
  className = "",
  onFocus,
  onEscape,
}: {
  s: SearchState;
  inputRef: RefObject<HTMLInputElement | null>;
  className?: string;
  onFocus?: () => void;
  onEscape?: () => void;
}) {
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        s.addTag(s.text);
      }}
      className={`flex items-center gap-1.5 pl-2 pr-3 text-white ${className}`}
    >
      <span aria-hidden="true" className="pl-1 text-white/60">⌕</span>
      {s.tags.map((t) => (
        <span key={t} className="flex h-7 flex-none items-center gap-1 bg-white pl-2.5 pr-1 text-[11px] font-medium text-cobalt">
          <span className="max-w-[110px] truncate">{t}</span>
          <button
            type="button"
            aria-label={`Remove ${t}`}
            onMouseDown={keepFocus}
            onClick={() => s.setTags(s.tags.filter((x) => x !== t))}
            className="grid size-5 place-items-center text-[13px] leading-none"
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
        value={s.text}
        placeholder={s.tags.length ? "" : "Search"}
        onFocus={onFocus}
        onChange={(e) => s.setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Backspace" && !s.text && s.tags.length) s.setTags(s.tags.slice(0, -1));
          if (e.key === "Escape") onEscape?.();
        }}
        className="h-full w-full min-w-0 bg-transparent pl-1 text-[12px] outline-none placeholder:text-white/55"
      />
      {(s.text || s.tags.length > 0) && (
        <button type="button" onMouseDown={keepFocus} onClick={s.reset} className="flex-none text-[11px] text-white/60 hover:text-white">
          Clear
        </button>
      )}
    </form>
  );
}
