import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { LocalTime } from "@/components/ui/LocalTime";
import { isAdmin } from "@/lib/admin";
import { ITEMS } from "./nav";

// Pieces shared by the admin pages.

// Every admin page: the admin bars, and only admins get in. proxy.ts turns
// everyone else away first; this is the second check.
export function AdminPage({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <AppShell own={ITEMS}>
      <div className={`px-4 pt-3 md:pt-8 ${wide ? "md:max-w-[900px]" : "md:max-w-[720px]"}`}>
        <Suspense fallback={<div className="mt-3 h-[200px] bg-card/60" />}>
          <Gate>{children}</Gate>
        </Suspense>
      </div>
    </AppShell>
  );
}

async function Gate({ children }: { children: React.ReactNode }) {
  if (!(await isAdmin())) {
    return <p className="pt-7 text-[12px] text-heading">Not here.</p>;
  }
  return <>{children}</>;
}

export function Title({ children }: { children: React.ReactNode }) {
  return <h1 className="font-display text-[14px] text-heading md:text-[16px]">{children}</h1>;
}

export function Section({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-5 text-[10px] font-medium uppercase text-text">{children}</h2>;
}

export function Empty({ text }: { text: string }) {
  return <p className="mt-3 bg-card p-4 text-[11px] text-card-muted">{text}</p>;
}

// `on`: inside a white card, or straight on the page
export function Badge({ children, strong, on = "card" }: { children: React.ReactNode; strong?: boolean; on?: "card" | "page" }) {
  const look =
    on === "page"
      ? strong
        ? "bg-accent text-accent-text"
        : "border border-line text-text"
      : strong
        ? "bg-card-accent text-card-accent-text"
        : "border border-card-muted/40 text-card-muted";
  return (
    <span className={`flex-none px-2 py-0.5 text-[10px] font-bold uppercase ${look}`}>
      {children}
    </span>
  );
}

// "28 Nov", in the reader's own time zone
export const day = (iso: string) => <LocalTime iso={iso} look="day" />;

// a few shown, the rest behind "Show more"
export function More<T>({ items, render, shown = 5 }: { items: T[]; render: (list: T[]) => React.ReactNode; shown?: number }) {
  return (
    <>
      {render(items.slice(0, shown))}
      {items.length > shown && (
        <details className="group">
          <summary className="mt-2 flex h-9 cursor-pointer list-none items-center justify-center border border-line text-[11px] font-semibold text-heading group-open:hidden">
            Show {items.length - shown} more
          </summary>
          {render(items.slice(shown))}
        </details>
      )}
    </>
  );
}
