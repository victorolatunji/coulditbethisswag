import type { Metadata } from "next";
import Link from "next/link";
import { getReports } from "@/lib/admin";
import { getSuspended } from "@/lib/admin-checks";
import { AdminPage, day, Title } from "../../shared";
import { KIND, OUTCOME } from "../ReportRows";
import { GiveStrike } from "../GiveStrike";
import { ReportDecision } from "./ReportDecision";

export const metadata: Metadata = { title: "Report" };

export default function Page({ params }: PageProps<"/admin/reports/[id]">) {
  return (
    <AdminPage>
      <Link href="/admin/reports" className="text-[11px] font-medium text-text underline underline-offset-2">
        ‹ Reports
      </Link>
      <Report params={params} />
    </AdminPage>
  );
}

async function Report({ params }: { params: PageProps<"/admin/reports/[id]">["params"] }) {
  const { id } = await params;
  const [[r], suspended] = await Promise.all([getReports(id), getSuspended()]);
  if (!r) return <p className="pt-6 text-[12px] text-heading">Report not found.</p>;
  const facts: [string, React.ReactNode][] = [
    ["Deal", r.title],
    ["Client", r.client],
    ["Shopper", r.shopper],
    ["Paid", r.total ?? "–"],
    ["Reported", day(r.at)],
    ["Status", OUTCOME[r.status] + (r.refund ? ` · ${r.refund.toFixed(2)} ${r.currency}` : "")],
  ];
  return (
    <>
      <div className="mt-3">
        <Title>{KIND[r.kind] ?? r.kind}</Title>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 bg-card p-3.5 text-card-text">
        {facts.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-[10px] font-medium uppercase text-card-muted">{k}</dt>
            <dd className="truncate text-[11px]">{v}</dd>
          </div>
        ))}
      </dl>
      {r.note && <p className="mt-2 bg-card p-3.5 text-[11px] text-card-text">&ldquo;{r.note}&rdquo;</p>}
      {r.photos.length > 0 && (
        <div className="mt-2 grid grid-cols-4 gap-1.5 md:grid-cols-6">
          {r.photos.map((p) => (
            <a key={p} href={p} target="_blank" rel="noopener noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p} alt="Report photo" className="aspect-square w-full object-cover" />
            </a>
          ))}
        </div>
      )}
      <Link href={`/admin/deals/${r.dealId}`} className="mt-2 flex h-9 items-center justify-center border border-heading text-[11px] font-semibold text-heading">
        Read the deal chat
      </Link>
      {r.status === "open" ? (
        <ReportDecision id={r.id} currency={r.currency} kind={r.kind} />
      ) : (
        r.adminNote && <p className="mt-3 text-[11px] text-text">Our note: {r.adminNote}</p>
      )}
      {/* a false report, or a shopper who broke the rules */}
      <div className="mt-3 space-y-2">
        {r.clientId && !suspended("client", r.clientId) && <GiveStrike on="page" userId={r.clientId} side="client" who={r.client} dealId={r.dealId} />}
        {r.shopperId && !suspended("shopper", r.shopperId) && <GiveStrike on="page" userId={r.shopperId} side="shopper" who={r.shopper} dealId={r.dealId} />}
      </div>
    </>
  );
}
