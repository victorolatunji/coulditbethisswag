import { AddToHome } from "./AddToHome";
import { AlertsAsk } from "./AlertsAsk";
import { BottomNav } from "./BottomNav";
import { FreshOnReturn } from "./FreshOnReturn";
import type { OwnItem } from "./nav-items";
import { PhoneHeader } from "./PhoneHeader";
import { TopNav } from "./TopNav";

// Phone (under 768px): wordmark at the top, the slim floating menu at the
// bottom. The page ends with the dock's full height of space
// (menu, search box, gaps + safe area), so the last
// content always ends above it and is never covered.
// `fill`: for screens that hold their own layout (a chat), no bottom space.
// Web (768px and up): one top bar and pages can use two columns.
// `shopper`: the same bars with the shopper side's items.
// `bare`: no menus at all (the shopper sign in: nothing to do before it).
// `own`: the same bars with the items a page brings itself.
export function AppShell({ children, fill, shopper, own, bare }: { children: React.ReactNode; fill?: boolean; shopper?: boolean; own?: OwnItem[]; bare?: boolean }) {
  if (bare) {
    return <main className="mx-auto w-full max-w-[480px] pt-[var(--safe-top)] md:max-w-[1200px] md:px-4">{children}</main>;
  }
  return (
    <>
      <FreshOnReturn />
      <TopNav shopper={shopper} own={own} />
      <PhoneHeader shopper={shopper} home={own?.[0].href} />
      <main
        className={`mx-auto w-full max-w-[480px] md:max-w-[1200px] md:px-4 ${fill ? "" : "pb-[calc(140px+env(safe-area-inset-bottom,0px))] md:pb-16"}`}
      >
        {children}
      </main>
      <BottomNav shopper={shopper} own={own} />
      <AddToHome side={own ? "own" : shopper ? "shopper" : "client"} />
      {!own && <AlertsAsk side={shopper ? "shopper" : "client"} />}
    </>
  );
}
