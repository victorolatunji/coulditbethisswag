import { BottomNav } from "./BottomNav";

// Phone-width column with room at the bottom for the floating nav.
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <main
        className="mx-auto w-full max-w-[480px] pb-[150px]"
        style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
      >
        {children}
      </main>
      <BottomNav />
    </>
  );
}
