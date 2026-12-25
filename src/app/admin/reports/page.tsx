import type { Metadata } from "next";
import Link from "next/link";
import { getFlags, getReports, type AdminFlag } from "@/lib/admin";
import { AdminPage, Badge, day, Empty, More, Section, Title } from "../shared";
import { FlagDecision } from "./FlagDecision";
import { ReportRows } from "./ReportRows";

export const metadata: Metadata = { title: "Reports" };

const TABS = [
  { id: "problems", label: "Problems" },
  { id: "flags", label: "Chat flags" },
] as const;

const REASON: Record<string, string> = { phone: "Phone", email: "Email", link: "Link", handle: "@handle", words: "Off-app words", receipt: "Receipt" };

export default function Page({ searchParams }: PageProps<"/admin/reports">) {
  return (
    <AdminPage>
      <Reports searchParams={searchParams} />
    </AdminPage>
  );
}

async function Reports({ searchParams }: { searchParams: PageProps<"/admin/reports">["searchParams"] }) {
  const sp = await searchParams;
  const tab = TABS.find((t) => t.id === sp.tab) ?? TABS[0];
  const [reports, flags] = await Promise.all([getReports(), getFlags()]);
  const waiting = flags.filter((f) => f.status === "open" || f.appealStatus === "open");
  const counts = { problems: reports.filter((r) => r.status === "open").length, flags: waiting.length };

  return (
    <>
      <Title>Reports</Title>
      <nav className="mt-4 grid grid-cols-2 border border-line">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={t.id === "problems" ? "/admin/reports" : `/admin/reports?tab=${t.id}`}
            aria-current={t.id === tab.id ? "page" : undefined}
            className={`flex h-8 items-center justify-center text-[11px] font-semibold ${t.id === tab.id ? "bg-accent text-accent-text" : "text-heading"}`}
          >
            {t.label} ({counts[t.id]})
          </Link>
        ))}
      </nav>
      {tab.id === "problems" ? <Problems reports={reports} /> : <Flags flags={flags} waiting={waiting} />}
    </>
  );
}

function Problems({ reports }: { reports: Awaited<ReturnType<typeof getReports>> }) {
  const open = reports.filter((r) => r.status === "open");
  const done = reports.filter((r) => r.status !== "open");
  return (
    <>
      <ReportRows reports={open} empty="No open reports." />
      {done.length > 0 && (
        <>
          <Section>Decided ({done.length})</Section>
          <More items={done} render={(list) => <ReportRows reports={list} />} />
        </>
      )}
    </>
  );
}

function Flags({ flags, waiting }: { flags: AdminFlag[]; waiting: AdminFlag[] }) {
  const done = flags.filter((f) => !waiting.includes(f));
  return (
    <>
      <FlagList flags={waiting} empty="No flags." />
      {done.length > 0 && (
        <>
          <Section>Decided ({done.length})</Section>
          <More items={done} render={(list) => <FlagList flags={list} />} />
        </>
      )}
    </>
  );
}

function FlagList({ flags, empty = "No flags." }: { flags: AdminFlag[]; empty?: string }) {
  if (!flags.length) return <Empty text={empty} />;
  return (
    <ul className="mt-3 space-y-2">
      {flags.map((f) => {
        const appeal = f.appealStatus === "open";
        const open = f.status === "open" || appeal;
        return (
          <li key={f.id} className={`bg-card p-3.5 text-card-text ${open ? "" : "opacity-70"}`}>
            <div className="flex items-start justify-between gap-3">
              <b className="min-w-0 truncate text-[12px]">
                {f.who} <span className="font-normal text-card-muted">· {f.isShopper ? "shopper" : "client"}</span>
              </b>
              <Badge strong={open}>{appeal ? "Appeal" : f.status === "open" ? "Open" : f.status === "strike" ? "Strike" : "Dismissed"}</Badge>
            </div>
            <p className="truncate pt-1 text-[11px] text-card-muted">
              {f.reasons.map((r) => REASON[r] ?? r).join(" · ")} · {day(f.at)} ·{" "}
              <Link href={`/admin/deals/${f.dealId}`} className="underline underline-offset-2">
                {f.title}
              </Link>
            </p>
            <p className="mt-2 border-l-2 border-card-down pl-2.5 text-[11px]">&ldquo;{f.original}&rdquo;</p>
            {f.appeal && <p className="mt-2 border-l-2 border-card-accent pl-2.5 text-[11px]">Appeal: &ldquo;{f.appeal}&rdquo;</p>}
            {f.appealStatus === "removed" && <p className="pt-1 text-[11px] text-card-muted">Strike removed.</p>}
            {open && <FlagDecision id={f.id} appeal={appeal} canStrike={f.isShopper} />}
          </li>
        );
      })}
    </ul>
  );
}
