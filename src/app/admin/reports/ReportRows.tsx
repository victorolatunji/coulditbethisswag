import Link from "next/link";
import type { AdminReport } from "@/lib/admin";
import { PROBLEM_KINDS } from "@/lib/chats";
import { Badge, day, Empty } from "../shared";

export const KIND = Object.fromEntries(PROBLEM_KINDS.map((k) => [k.id, k.label]));
export const OUTCOME: Record<AdminReport["status"], string> = {
  open: "Open",
  refunded: "Full refund",
  part_refunded: "Part refund",
  rejected: "Rejected",
};

export function ReportRows({ reports, empty = "No reports." }: { reports: AdminReport[]; empty?: string }) {
  if (!reports.length) return <Empty text={empty} />;
  return (
    <ul className="mt-3 space-y-2">
      {reports.map((r) => (
        <li key={r.id}>
          <Link href={`/admin/reports/${r.id}`} className={`block bg-card p-3.5 text-card-text ${r.status !== "open" ? "opacity-70" : ""}`}>
            <div className="flex items-start justify-between gap-3">
              <b className="min-w-0 truncate text-[14px]">{KIND[r.kind] ?? r.kind}</b>
              <Badge strong={r.status === "open"}>{OUTCOME[r.status]}</Badge>
            </div>
            <p className="truncate pt-1 text-[11.5px] text-card-muted">
              {r.title} · {r.client} → {r.shopper} · {day(r.at)}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
