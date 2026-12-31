import type { Metadata } from "next";
import Link from "next/link";
import { getStrikes, type AdminStrike, type Limited } from "@/lib/admin-checks";
import { getDebts, getFlags, getHeldDeals, getReports, type AdminFlag, type Debt, type HeldDeal } from "@/lib/admin";
import { cad } from "@/lib/pay-words";
import { AdminPage, Badge, day, Empty, More, Section, Title } from "../shared";
import { AppealDecision, LiftSuspension, RemoveStrike } from "./StrikeDecision";
import { DebtPaid } from "./CaseButtons";
import { FlagDecision } from "./FlagDecision";
import { HeldDecision } from "./HeldDecision";
import { ReportRows } from "./ReportRows";

export const metadata: Metadata = { title: "Reports" };

const TABS = [
  { id: "problems", label: "Problems" },
  { id: "flags", label: "Chat flags" },
  { id: "strikes", label: "Strikes" },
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
  const [reports, flags, strikes, held, debts] = await Promise.all([getReports(), getFlags(), getStrikes(), getHeldDeals(), getDebts()]);
  const suspended = new Set(strikes.limited.filter((l) => l.suspended).map((l) => `${l.side}-${l.userId}`));
  const waiting = flags.filter((f) => f.status === "open");
  const counts = { problems: reports.filter((r) => r.status === "open").length, flags: waiting.length, strikes: strikes.strikes.filter((s) => s.status === "active").length };

  return (
    <>
      <Title>Reports</Title>
      <nav className="mt-4 grid grid-cols-3 border border-line">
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
      {tab.id === "problems" ? <Problems reports={reports} debts={debts} /> : tab.id === "flags" ? <Flags flags={flags} waiting={waiting} suspended={suspended} /> : <Strikes {...strikes} held={held} />}
    </>
  );
}

function Problems({ reports, debts }: { reports: Awaited<ReturnType<typeof getReports>>; debts: Debt[] }) {
  const open = reports.filter((r) => r.status === "open");
  const done = reports.filter((r) => r.status !== "open");
  return (
    <>
      <ReportRows reports={open} empty="No open cases." />
      {debts.length > 0 && (
        <>
          <Section>Owed to us ({debts.length})</Section>
          <ul className="mt-3 space-y-2">
            {debts.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 bg-card p-3.5 text-[11px] text-card-text">
                <span className="min-w-0">
                  <b className="block truncate text-[12px]">
                    {d.shopper} · {cad(d.amount)}
                  </b>
                  {d.reportId && (
                    <Link href={`/admin/reports/${d.reportId}`} className="text-card-muted underline underline-offset-2">
                      Case {d.caseNo}
                    </Link>
                  )}
                </span>
                <DebtPaid id={d.id} who={d.shopper} amount={cad(d.amount)} />
              </li>
            ))}
          </ul>
        </>
      )}
      {done.length > 0 && (
        <>
          <Section>Decided ({done.length})</Section>
          <More items={done} render={(list) => <ReportRows reports={list} />} />
        </>
      )}
    </>
  );
}

function Flags({ flags, waiting, suspended }: { flags: AdminFlag[]; waiting: AdminFlag[]; suspended: Set<string> }) {
  const done = flags.filter((f) => !waiting.includes(f));
  return (
    <>
      <FlagList flags={waiting} suspended={suspended} empty="No flags." />
      {done.length > 0 && (
        <>
          <Section>Decided ({done.length})</Section>
          <More items={done} render={(list) => <FlagList flags={list} />} />
        </>
      )}
    </>
  );
}

function FlagList({ flags, suspended, empty = "No flags." }: { flags: AdminFlag[]; suspended?: Set<string>; empty?: string }) {
  if (!flags.length) return <Empty text={empty} />;
  return (
    <ul className="mt-3 space-y-2">
      {flags.map((f) => {
        const open = f.status === "open";
        return (
          <li key={f.id} className={`bg-card p-3.5 text-card-text ${open ? "" : "opacity-70"}`}>
            <div className="flex items-start justify-between gap-3">
              <b className="min-w-0 truncate text-[12px]">
                {f.who} <span className="font-normal text-card-muted">· {f.isShopper ? "shopper" : "client"}</span>
              </b>
              <Badge strong={open}>{f.status === "open" ? "Open" : f.status === "strike" ? "Strike" : "Dismissed"}</Badge>
            </div>
            <p className="truncate pt-1 text-[11px] text-card-muted">
              {f.reasons.map((r) => REASON[r] ?? r).join(" · ")} · {day(f.at)} ·{" "}
              <Link href={`/admin/deals/${f.dealId}`} className="underline underline-offset-2">
                {f.title}
              </Link>
            </p>
            <p className="mt-2 border-l-2 border-card-down pl-2.5 text-[11px]">&ldquo;{f.original}&rdquo;</p>
            {open && <FlagDecision id={f.id} canStrike={!!f.whoId && !suspended?.has(`${f.isShopper ? "shopper" : "client"}-${f.whoId}`)} />}
          </li>
        );
      })}
    </ul>
  );
}

// deals on hold to decide, appeals to answer, who is paused or suspended, the strikes that count, then the old ones
function Strikes({ strikes, limited, held }: { strikes: AdminStrike[]; limited: Limited[]; held: HeldDeal[] }) {
  const appeals = strikes.filter((s) => s.appealStatus === "open");
  const active = strikes.filter((s) => s.status === "active" && s.appealStatus !== "open");
  const past = strikes.filter((s) => s.status !== "active");
  return (
    <>
      {!strikes.length && !limited.length && !held.length && <Empty text="No strikes." />}
      {held.length > 0 && (
        <>
          <Section>Deals on hold ({held.length})</Section>
          <ul className="mt-3 space-y-2">
            {held.map((d) => (
              <li key={d.id} className="bg-card p-3.5 text-card-text">
                <div className="flex items-start justify-between gap-3">
                  <Link href={`/admin/deals/${d.id}`} className="min-w-0 truncate text-[12px] font-bold underline underline-offset-2">
                    {d.title}
                  </Link>
                  <Badge>{d.status === "completed" ? "Finished" : d.stage}</Badge>
                </div>
                <p className="truncate pt-1 text-[11px] text-card-muted">
                  {d.client} → {d.shopper}
                  {d.total ? ` · ${d.total}` : ""}
                </p>
                <HeldDecision deal={d} />
              </li>
            ))}
          </ul>
        </>
      )}
      {appeals.length > 0 && (
        <>
          <Section>Appeals ({appeals.length})</Section>
          <StrikeList strikes={appeals} />
        </>
      )}
      {limited.length > 0 && (
        <>
          <Section>Paused or suspended ({limited.length})</Section>
          <ul className="mt-3 space-y-2">
            {limited.map((l) => (
              <li key={`${l.side}-${l.userId}`} className="flex items-center justify-between gap-3 bg-card p-3.5 text-card-text">
                <span className="min-w-0">
                  <b className="block truncate text-[12px]">
                    {l.who} <span className="font-normal text-card-muted">· {l.side}</span>
                  </b>
                  <small className="block pt-0.5 text-[11px] text-card-muted">
                    {l.strikes} strike{l.strikes === 1 ? "" : "s"} · {l.suspended ? "suspended" : <>paused until {day(l.pausedUntil!)}</>}
                  </small>
                </span>
                {l.suspended && <LiftSuspension userId={l.userId} side={l.side} who={l.who} />}
              </li>
            ))}
          </ul>
        </>
      )}
      {active.length > 0 && (
        <>
          <Section>Active ({active.length})</Section>
          <More items={active} shown={20} render={(list) => <StrikeList strikes={list} />} />
        </>
      )}
      {past.length > 0 && (
        <>
          <details className="group mt-6">
            <summary className="flex h-8 cursor-pointer list-none items-center justify-between border border-line px-3 text-[11px] font-semibold text-heading">
              Past strikes ({past.length})
              <span aria-hidden="true" className="group-open:rotate-90">›</span>
            </summary>
            <More items={past} render={(list) => <StrikeList strikes={list} />} />
          </details>
        </>
      )}
    </>
  );
}

const STRIKE: Record<AdminStrike["status"], string> = { active: "Strike", removed: "Removed", expired: "Dropped off" };

function StrikeList({ strikes }: { strikes: AdminStrike[] }) {
  return (
    <ul className="mt-3 space-y-2">
      {strikes.map((s) => {
        const open = s.appealStatus === "open";
        return (
          <li key={s.id} className={`bg-card p-3.5 text-card-text ${open || s.status === "active" ? "" : "opacity-70"}`}>
            <div className="flex items-start justify-between gap-3">
              <b className="min-w-0 truncate text-[12px]">
                {s.who} <span className="font-normal text-card-muted">· {s.side}</span>
              </b>
              <Badge strong={open}>{open ? "Appeal" : s.fraud && s.status === "active" ? "Fraud" : STRIKE[s.status]}</Badge>
            </div>
            <p className="pt-1 text-[11px] text-card-muted">
              {day(s.at)}
              {s.appealStatus === "kept" && " · appeal rejected"}
              {s.dealId && (
                <>
                  {" · "}
                  <Link href={`/admin/deals/${s.dealId}`} className="underline underline-offset-2">
                    Deal
                  </Link>
                </>
              )}
            </p>
            <p className="mt-2 border-l-2 border-card-down pl-2.5 text-[11px] [overflow-wrap:anywhere]">&ldquo;{s.reason}&rdquo;</p>
            {s.appeal && <p className="mt-2 border-l-2 border-card-accent pl-2.5 text-[11px] [overflow-wrap:anywhere]">Appeal: &ldquo;{s.appeal}&rdquo;</p>}
            {open ? (
              <AppealDecision id={s.id} />
            ) : (
              s.status === "active" && (
                <div className="mt-2.5">
                  <RemoveStrike id={s.id} who={s.who} />
                </div>
              )
            )}
          </li>
        );
      })}
    </ul>
  );
}
