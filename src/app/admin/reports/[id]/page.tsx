import type { Metadata } from "next";
import Link from "next/link";
import { getAdminCase, getReports } from "@/lib/admin";
import { getSuspended } from "@/lib/admin-checks";
import { cad } from "@/lib/pay-words";
import { AdminPage, Badge, day, Title } from "../../shared";
import { DebtPaid, ReopenCase } from "../CaseButtons";
import { KIND, OUTCOME } from "../ReportRows";
import { GiveStrike } from "../GiveStrike";
import { CaseChats } from "./CaseChats";
import { ReportDecision } from "./ReportDecision";

export const metadata: Metadata = { title: "Case" };

// One case: what happened, our chat with each side, and the decision.
export default function Page({ params, searchParams }: PageProps<"/admin/reports/[id]">) {
  return (
    <AdminPage>
      <Link href="/admin/reports" className="text-[11px] font-medium text-text underline underline-offset-2">
        ‹ Reports
      </Link>
      <Report params={params} searchParams={searchParams} />
    </AdminPage>
  );
}

async function Report({ params, searchParams }: Pick<PageProps<"/admin/reports/[id]">, "params" | "searchParams">) {
  const [{ id }, { chat }] = await Promise.all([params, searchParams]);
  const [[r], c, suspended] = await Promise.all([getReports(id), getAdminCase(id), getSuspended()]);
  if (!r || !c) return <p className="pt-6 text-[12px] text-heading">Report not found.</p>;
  const open = r.status === "open";
  const start = chat === "shopper" || (chat !== "client" && r.wrote.shopper && !r.wrote.client) ? "shopper" : "client";
  return (
    <>
      <div className="mt-3 flex items-center justify-between gap-3">
        <Title>Case {r.no}</Title>
        <Badge on="page" strong={open}>
          {r.returning ? "Return" : OUTCOME[r.status]}
        </Badge>
      </div>
      <div className="mt-3 bg-card p-3.5 text-card-text">
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 text-[11px]">
            <b className="block text-[12px]">{KIND[r.kind] ?? r.kind}</b>
            <span className="block truncate pt-0.5">{r.title}</span>
            <span className="block pt-0.5 text-card-muted">
              {[r.total && `${r.total} paid`, r.before && "Reopened"].filter(Boolean).join(" · ")}
              {(r.total || r.before) && " · "}
              {day(r.at)}
            </span>
          </p>
          <Link href={`/admin/deals/${r.dealId}`} className="flex-none border border-card-accent px-3 py-1.5 text-[11px] font-semibold text-card-heading">
            Deal
          </Link>
        </div>
        {r.photos.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {r.photos.map((p) => (
              <a key={p} href={p} target="_blank" rel="noopener noreferrer" aria-label="Open photo">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p} alt="Report photo" className="size-14 object-cover" />
              </a>
            ))}
          </div>
        )}
      </div>
      <CaseChats key={`${r.id} ${start}`} id={r.id} open={open} chats={c.chats} name={c.name} start={start} />
      {open ? (
        <ReportDecision key={`${c.back?.state} ${r.before}`} id={r.id} currency={r.currency} kind={r.kind} c={c} before={r.before} first={r.before && `${OUTCOME[r.before as keyof typeof OUTCOME]}${r.before === "part_refunded" && r.refund ? ` · ${cad(r.refund)}` : ""}`} />
      ) : (
        <div className="mt-2 flex items-center justify-between gap-3 bg-card p-3.5 text-[11px] text-card-text">
          <p className="min-w-0 [overflow-wrap:anywhere]">
            <b>
              {OUTCOME[r.status]}
              {r.refund ? ` · ${r.refund.toFixed(2)} ${r.currency}` : ""}
              {c.fraud && " · Fraud"}
            </b>
            {r.adminNote && <span className="block pt-0.5 text-card-muted">Our note: {r.adminNote}</span>}
          </p>
          {c.canReopen && <ReopenCase id={r.id} />}
        </div>
      )}
      {c.debt && (
        <div className="mt-2 flex items-center justify-between gap-3 bg-card p-3.5 text-[11px] text-card-text">
          <p>
            {r.shopper} owes us <b>{cad(c.debt.amount)}</b>
          </p>
          <DebtPaid id={c.debt.id} who={r.shopper} amount={cad(c.debt.amount)} />
        </div>
      )}
      {/* a false report, or a shopper who broke the rules */}
      <div className="mt-2 grid grid-cols-2 gap-2 bg-card p-3.5 text-card-text empty:hidden">
        {r.clientId && !suspended("client", r.clientId) && <GiveStrike on="case" userId={r.clientId} side="client" who={r.client} dealId={r.dealId} />}
        {r.shopperId && !suspended("shopper", r.shopperId) && <GiveStrike on="case" userId={r.shopperId} side="shopper" who={r.shopper} dealId={r.dealId} />}
      </div>
    </>
  );
}
