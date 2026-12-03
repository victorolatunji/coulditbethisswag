import Link from "next/link";
import { WordmarkHorizontal } from "@/components/brand/Wordmark";

// Phone only: wordmark and profile at the top of every page. It scrolls
// away with the page, so nothing sits over the content at the top.
export function PhoneHeader() {
  return (
    <header
      className="flex items-center justify-between px-4 pb-2 md:hidden"
      style={{ paddingTop: "calc(10px + env(safe-area-inset-top, 0px))" }}
    >
      <Link href="/" aria-label="Home">
        <WordmarkHorizontal width={168} />
      </Link>
      <Link
        href="/me"
        aria-label="Your profile"
        className="grid size-8 place-items-center rounded-full bg-surface text-[11px] font-bold text-surface-text"
      >
        ME
      </Link>
    </header>
  );
}
