"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { QuestionMark } from "@/components/brand/Wordmark";
import { addIt, askLater, askNow, canAdd, close, countPage, getOpen, inHomeApp, markAdded, subscribe, type Side, type View } from "@/lib/home-screen";
import { hasSearch } from "./nav-items";

// It only pops up by itself where nobody is in the middle of something
// (never on forms, chats or an item).
const QUIET_PAGES = ["/", "/heat", "/shoppers", "/orders", "/shopper", "/shopper/quotes", "/shopper/requests", "/shopper/deals"];
const quiet = (path: string) => QUIET_PAGES.includes(path) || path.startsWith("/worlds/");

const WORDS: Record<Side, { title: string; text: string }> = {
  client: { title: "Keep us one tap away", text: "Put CouldItBeThis on your home screen. It opens like an app." },
  shopper: { title: "Your deals, one tap away", text: "Put the shopper app on your home screen." },
};

// The small card that offers to put the app on the home screen (phones only).
export function AddToHome({ side }: { side: Side }) {
  const pathname = usePathname();
  const open = useSyncExternalStore(subscribe, getOpen, () => null);

  useEffect(() => {
    if (inHomeApp()) return markAdded(side);
    countPage(side, pathname);
    if (!quiet(pathname)) return;
    const t = setTimeout(() => askLater(side, pathname), 2500); // after the splash, once the page has settled
    return () => clearTimeout(t);
  }, [side, pathname]);

  useEffect(() => {
    const onAdded = () => close(side, true);
    window.addEventListener("appinstalled", onAdded);
    return () => window.removeEventListener("appinstalled", onAdded);
  }, [side]);

  if (!open || (open.at !== pathname && !quiet(pathname))) return null;
  const asking = open.view === "ask";

  return (
    <section
      role="dialog"
      aria-label="Add to home screen"
      className="pop fixed inset-x-2.5 z-[45] mx-auto max-w-[460px] bg-card p-4 text-card-text shadow-[0_10px_24px_rgba(0,0,0,0.35)] outline-2 outline-bg"
      // just above the menu (which is taller where it has the search field)
      style={{ bottom: `calc(${hasSearch(pathname) ? 118 : 66}px + env(safe-area-inset-bottom, 0px))` }}
    >
      <div className="flex items-center gap-3">
        <AppIcon side={side} />
        <div className="min-w-0">
          <h2 className="font-display text-[16px] leading-tight text-card-heading">{asking ? WORDS[side].title : "Add to home screen"}</h2>
          {asking && <p className="pt-1 text-[12px] text-card-muted">{WORDS[side].text}</p>}
        </div>
      </div>
      {!asking && <Steps view={open.view} />}
      <div className="mt-3.5 flex gap-2">
        <button
          type="button"
          onClick={() => (asking ? addIt(side, pathname) : close(side, open.view !== "in-app"))}
          className="h-9 flex-1 bg-card-accent text-[12px] font-semibold text-card-accent-text"
        >
          {asking ? "Add it" : open.view === "in-app" ? "Got it" : "Done, it's added"}
        </button>
        {open.view !== "in-app" && (
          <button type="button" onClick={() => close(side, false)} className="h-9 flex-1 border border-card-accent text-[12px] font-semibold text-card-heading">
            Not now
          </button>
        )}
      </div>
    </section>
  );
}

// Opens the pop-up at a good moment: render it where that moment shows.
export function AskToAdd({ side }: { side: Side }) {
  const pathname = usePathname();
  useEffect(() => {
    const t = setTimeout(() => askNow(side, pathname), 1500);
    return () => clearTimeout(t);
  }, [side, pathname]);
  return null;
}

// The line in Profile: there any time, except inside the home screen app
// itself and on computers.
export function AddToHomeRow({ side, onCard, className = "" }: { side: Side; onCard?: boolean; className?: string }) {
  const pathname = usePathname();
  const show = useSyncExternalStore(
    () => () => {},
    canAdd,
    () => false,
  );
  if (!show) return null;
  return (
    <button
      type="button"
      onClick={() => addIt(side, pathname)}
      className={`flex w-full items-center justify-between text-[12px] font-semibold ${onCard ? "h-11 bg-card px-4 text-card-heading" : "h-9 border border-line px-3.5 text-heading"} ${className}`}
    >
      Add to home screen <span aria-hidden="true">›</span>
    </button>
  );
}

// the icon as it will look on the phone (same as lib/brand-icon.tsx)
function AppIcon({ side }: { side: Side }) {
  return (
    <span
      aria-hidden="true"
      className={`grid size-12 flex-none place-items-center rounded-[11px] border ${side === "shopper" ? "border-cobalt/25 bg-white text-cobalt" : "border-white/25 bg-cobalt text-white"}`}
    >
      <QuestionMark size={26} />
    </span>
  );
}

function Steps({ view }: { view: View }) {
  const steps: React.ReactNode[] =
    view === "in-app"
      ? [
          <>Open the menu at the top of this screen.</>,
          <>Tap <B>Open in browser</B>, then add it from there.</>,
        ]
      : view === "iphone"
        ? [
            <>Tap <B><ShareIcon /> Share</B>. Can&apos;t see it? Tap <B>•••</B> first.</>,
            <>Scroll to <B><PlusIcon /> Add to Home Screen</B>.</>,
            <>Tap <B>Add</B>. Then open it and sign in once.</>,
          ]
        : [
            <>Tap your browser&apos;s menu <B>⋮</B></>,
            <>Tap <B>Add to Home screen</B>.</>,
            <>Tap <B>Install</B> or <B>Add</B>.</>,
          ];
  return (
    <ol className="mt-3 space-y-2">
      {steps.map((s, i) => (
        <li key={i} className="flex items-center gap-2.5 text-[12px]">
          <span aria-hidden="true" className="grid size-5 flex-none place-items-center bg-card-accent text-[10px] font-bold text-card-accent-text">
            {i + 1}
          </span>
          <span>{s}</span>
        </li>
      ))}
    </ol>
  );
}

const B = ({ children }: { children: React.ReactNode }) => <b className="whitespace-nowrap font-semibold text-card-heading">{children}</b>;
const icon = { width: 14, height: 14, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, "aria-hidden": true, className: "inline -translate-y-px" } as const;
const ShareIcon = () => (
  <svg {...icon}>
    <path d="M12 15V3M8 6.5 12 3l4 3.5M8 10H5v11h14V10h-3" />
  </svg>
);
const PlusIcon = () => (
  <svg {...icon}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
    <path d="M12 8v8M8 12h8" />
  </svg>
);
