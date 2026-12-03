"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useId, useState } from "react";

type Props = { className?: string; autoFocus?: boolean; onDone?: () => void };

// The live search field: web top bar, the phone search pop-up, and the
// top of the Search page. On the Search page it filters as you type;
// anywhere else, Enter opens the Search page with what you typed.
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

function LiveSearchBar({ className = "", autoFocus, onDone }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const onSearchPage = pathname === "/search";
  const urlQuery = onSearchPage ? (params.get("q") ?? "") : "";

  const [value, setValue] = useState(urlQuery);
  const inputId = useId();

  // keep the box in step when the URL changes (back button, new page)
  const [lastUrlQuery, setLastUrlQuery] = useState(urlQuery);
  if (urlQuery !== lastUrlQuery) {
    setLastUrlQuery(urlQuery);
    setValue(urlQuery);
  }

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
        go(value);
        onDone?.();
        (document.activeElement as HTMLElement | null)?.blur();
      }}
      className={`flex h-10 items-center gap-2 bg-dock-field px-3.5 text-[13px] text-white ${className}`}
    >
      <span aria-hidden="true" className="text-white/60">⌕</span>
      <label htmlFor={inputId} className="sr-only">
        Search
      </label>
      <input
        id={inputId}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        autoFocus={autoFocus}
        value={value}
        placeholder="Search"
        onChange={(e) => {
          setValue(e.target.value);
          if (onSearchPage) go(e.target.value);
        }}
        className="h-full w-full min-w-0 bg-transparent outline-none placeholder:text-white/55"
      />
    </form>
  );
}
