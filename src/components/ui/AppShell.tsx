import { BottomNav } from "./BottomNav";
import { TopNav } from "./TopNav";

// Phone (under 768px): a phone-width column with room for the floating dock.
// Web (768px and up): the dock becomes a top bar and pages can use
// the full width with two columns. Same tokens and components everywhere.
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <TopNav />
      <main
        className="mx-auto w-full max-w-[480px] pb-[150px] md:max-w-[1200px] md:px-4 md:pb-16"
        style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
      >
        {children}
      </main>
      <BottomNav />
    </>
  );
}
