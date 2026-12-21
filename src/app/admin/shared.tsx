import Link from "next/link";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { adminMode } from "@/lib/admin";
import { DemoProvider } from "./demo";

// Pieces shared by the admin pages.

// Every admin page: the admin bars, and only admins get in.
export function AdminPage({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <AppShell admin>
      <div className={`px-4 pt-3 md:pt-8 ${wide ? "md:max-w-[900px]" : "md:max-w-[720px]"}`}>
        <Suspense fallback={<div className="mt-3 h-[200px] bg-card/60" />}>
          <Gate>{children}</Gate>
        </Suspense>
      </div>
    </AppShell>
  );
}

async function Gate({ children }: { children: React.ReactNode }) {
  const mode = await adminMode();
  if (!mode) {
    return (
      <div className="pt-7">
        <p className="text-[14px] text-heading">Admins only.</p>
        <Link href="/admin/login" className="mt-4 inline-flex h-10 items-center bg-accent px-4 text-[13px] font-semibold text-accent-text">
          Admin sign in
        </Link>
      </div>
    );
  }
  return (
    <DemoProvider on={mode === "demo"}>
      {mode === "demo" && (
        <p className="mb-3 border border-line px-3 py-2 text-[12px] font-semibold text-heading">Demo with sample data. Nothing is saved.</p>
      )}
      {children}
    </DemoProvider>
  );
}

export function Title({ children }: { children: React.ReactNode }) {
  return <h1 className="font-display text-[22px] text-heading md:text-[26px]">{children}</h1>;
}

export function Section({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-5 text-[11px] font-medium uppercase text-text">{children}</h2>;
}

export function Empty({ text }: { text: string }) {
  return <p className="mt-3 bg-card p-4 text-[12.5px] text-card-muted">{text}</p>;
}

export function Badge({ children, strong }: { children: React.ReactNode; strong?: boolean }) {
  return (
    <span
      className={`flex-none px-2 py-0.5 text-[10px] font-bold uppercase ${strong ? "bg-card-accent text-card-accent-text" : "border border-card-muted/40 text-card-muted"}`}
    >
      {children}
    </span>
  );
}

export const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

// a few shown, the rest behind "Show more"
export function More<T>({ items, render, shown = 5 }: { items: T[]; render: (list: T[]) => React.ReactNode; shown?: number }) {
  return (
    <>
      {render(items.slice(0, shown))}
      {items.length > shown && (
        <details className="group">
          <summary className="mt-2 flex h-10 cursor-pointer list-none items-center justify-center border border-line text-[12.5px] font-semibold text-heading group-open:hidden">
            Show {items.length - shown} more
          </summary>
          {render(items.slice(shown))}
        </details>
      )}
    </>
  );
}
