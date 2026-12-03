import { BottomNav } from "./BottomNav";
import { TopNav } from "./TopNav";

// Mobile first: a phone-width column with room for the floating dock.
// Tablet widens the column. Desktop (lg) swaps the dock for a top bar
// and lets pages use two columns. Same tokens and components everywhere.
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <TopNav />
      <main
        className="mx-auto w-full max-w-[480px] pb-[150px] md:max-w-[760px] lg:max-w-[1200px] lg:px-4 lg:pb-16"
        style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
      >
        {children}
      </main>
      <BottomNav />
    </>
  );
}
