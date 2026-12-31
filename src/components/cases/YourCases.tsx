import Link from "next/link";
import { CASE_KIND, caseLabel, casePath, type CaseRow } from "@/lib/cases";
import { getMyCases } from "@/lib/cases-server";
import type { SupportSide } from "@/lib/support";

const DOT = <span aria-label="New" className="size-2 flex-none rounded-full bg-[#E5262B]" />;

// Profile's "Your cases" line, only for someone who has one. A single case
// opens straight away. Same look as "Message our team" under it.
export async function YourCases({ side, className = "" }: { side: SupportSide; className?: string }) {
  const cases = await getMyCases(side);
  if (!cases.length) return null;
  const one = cases.length === 1 ? cases[0] : null;
  return (
    <Link
      href={one ? casePath(side, one.id) : casePath(side, "").slice(0, -1)}
      className={`flex w-full items-center justify-between gap-3 bg-card px-4 py-3 text-left text-[11px] font-semibold text-card-heading ${className}`}
    >
      {one ? `Your case ${one.no}` : "Your cases"}
      <span className="flex min-w-0 items-center gap-2">
        {cases.some((c) => c.unread) && DOT}
        <span className="truncate font-normal text-card-muted">{caseLabel(cases[0])}</span>
        <span aria-hidden="true">›</span>
      </span>
    </Link>
  );
}

export function CaseList({ side, cases }: { side: SupportSide; cases: CaseRow[] }) {
  if (!cases.length) return <p className="mt-3 bg-card p-4 text-[11px] text-card-muted">No cases.</p>;
  return (
    <ul className="mt-3 space-y-2">
      {cases.map((c) => (
        <li key={c.id}>
          <Link href={casePath(side, c.id)} className={`flex items-center justify-between gap-3 bg-card p-3.5 text-card-text ${c.status === "open" ? "" : "opacity-70"}`}>
            <span className="min-w-0">
              <b className="block truncate text-[12px]">
                Case {c.no} · {c.title}
              </b>
              <small className="block truncate pt-0.5 text-[11px] text-card-muted">
                {CASE_KIND[c.kind] ?? "Something else"} · {caseLabel(c)}
              </small>
            </span>
            <span className="flex flex-none items-center gap-2">
              {c.unread && DOT}
              <span aria-hidden="true">›</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
