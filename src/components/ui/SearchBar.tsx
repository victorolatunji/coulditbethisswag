"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useId, useState } from "react";
import { SEARCH_SUGGESTIONS } from "@/lib/sample-data";

type Props = { className?: string };

// The live search bar, shared by the phone dock and the web top bar.
// On the Search page it filters results as you type. Anywhere else,
// pressing Enter opens the Search page with what you typed.
// While empty, suggested searches scroll through it one at a time.
export function SearchBar(props: Props) {
  return (
    <Suspense fallback={<Shell {...props} />}>
      <LiveSearchBar {...props} />
    </Suspense>
  );
}

function Shell({ className = "" }: Props) {
  return <div className={`flex h-10 items-center gap-2 bg-dock-field px-3.5 ${className}`} />;
}

function LiveSearchBar({ className = "" }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const onSearchPage = pathname === "/search";
  const urlQuery = onSearchPage ? (params.get("q") ?? "") : "";

  const [value, setValue] = useState(urlQuery);
  const [focused, setFocused] = useState(false);
  const [tick, setTick] = useState(0);
  const inputId = useId();

  // keep the box in step when the URL changes (back button, new page)
  const [lastUrlQuery, setLastUrlQuery] = useState(urlQuery);
  if (urlQuery !== lastUrlQuery) {
    setLastUrlQuery(urlQuery);
    setValue(urlQuery);
  }

  // rotate the suggested search every few seconds
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => setTick((t) => t + 1), 2600);
    return () => clearInterval(id);
  }, []);

  const suggestion = SEARCH_SUGGESTIONS[tick % SEARCH_SUGGESTIONS.length];

  function go(next: string) {
    const url = next.trim() ? `/search?q=${encodeURIComponent(next.trim())}` : "/search";
    if (onSearchPage) router.replace(url, { scroll: false });
    else router.push(url);
  }

  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        go(value || (focused ? "" : suggestion));
      }}
      className={`relative flex h-10 items-center gap-2 bg-dock-field px-3.5 text-[13px] text-white ${className}`}
    >
      <span aria-hidden="true" className="text-white/60">⌕</span>
      <label htmlFor={inputId} className="sr-only">
        Search
      </label>
      <input
        id={inputId}
        type="search"
        autoComplete="off"
        autoFocus={onSearchPage}
        value={value}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => {
          setValue(e.target.value);
          if (onSearchPage) go(e.target.value);
        }}
        className="peer h-full w-full min-w-0 bg-transparent outline-none"
      />
      {!value && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-9 right-3 flex items-center overflow-hidden text-white/55"
        >
          <span key={suggestion} className="swag-ticker truncate">
            {suggestion}
          </span>
        </span>
      )}
    </form>
  );
}
