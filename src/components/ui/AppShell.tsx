import { BottomNav } from "./BottomNav";
import { PhoneHeader } from "./PhoneHeader";
import { TopNav } from "./TopNav";

// Phone (under 768px): wordmark at the top, the slim floating menu at the
// bottom. The page ends with the dock's full height of space
// (menu 52px + its 10px gap + safe area + air), so the last
// content always ends above it and is never covered.
// Web (768px and up): one top bar and pages can use two columns.
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <TopNav />
      <PhoneHeader />
      <main
        className="mx-auto w-full max-w-[480px] pb-[calc(84px+env(safe-area-inset-bottom,0px))] md:max-w-[1200px] md:px-4 md:pb-16"
      >
        {children}
      </main>
      <BottomNav />
    </>
  );
}
