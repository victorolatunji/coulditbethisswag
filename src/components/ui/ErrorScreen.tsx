"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { SIDE_HOME, sideOf } from "@/lib/sides";
import { QuestionMark, WordmarkHorizontal } from "@/components/brand/Wordmark";

const RELOADED_AT = "swag-error-reload";
const AGAIN_AFTER = 60_000; // never reload by itself twice within a minute

// a page's file is gone: usually a new version went live while the old one was open
function missingFile(error: unknown) {
  if (!(error instanceof Error)) return false;
  return error.name === "ChunkLoadError" || /load(ing)? (css )?chunk|dynamically imported module|importing a module script failed/i.test(error.message);
}

// What people see when a page breaks (error.tsx and global-error.tsx). A
// missing file fixes itself with one reload; anything else waits for a tap.
// No menus and no app links here: they could need the very thing that broke.
export function ErrorScreen({ error, home: ownHome }: { error: unknown; home?: string }) {
  const sideHome = SIDE_HOME[sideOf(usePathname() ?? "/")]; // Home on the same side
  const home = ownHome ?? sideHome;
  useEffect(() => {
    console.error(error);
    if (!missingFile(error)) return;
    try {
      if (Date.now() - Number(sessionStorage.getItem(RELOADED_AT) ?? 0) < AGAIN_AFTER) return;
      sessionStorage.setItem(RELOADED_AT, String(Date.now()));
    } catch {
      return; // can't remember that we reloaded, so don't risk a loop
    }
    location.reload();
  }, [error]);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-bg px-8 text-center">
      <WordmarkHorizontal width={116} />
      <span className="mt-10 grid size-12 place-items-center rounded-full border border-line text-icy">
        <QuestionMark size={20} />
      </span>
      <h1 className="font-display mt-4 text-[14px] leading-tight text-heading">That didn&apos;t load</h1>
      <p className="mt-1.5 max-w-[30ch] text-[11px] text-text">Check your connection, then try again.</p>
      <div className="mt-5 flex gap-2">
        <button type="button" onClick={() => location.reload()} className="h-9 bg-accent px-6 text-[12px] font-semibold text-accent-text">
          Try again
        </button>
        {/* a plain link on purpose: it loads the app fresh */}
        <a href={home} className="inline-flex h-9 items-center border border-line px-6 text-[12px] font-semibold text-heading">
          Home
        </a>
      </div>
    </main>
  );
}
