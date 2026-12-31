import Link from "next/link";
import type { AdminReport } from "@/lib/admin";
import { PROBLEM_KINDS } from "@/lib/chats";
import { LocalTime } from "@/components/ui/LocalTime";
import { Badge, day, Empty } from "../shared";

export const KIND = Object.fromEntries(PROBLEM_KINDS.map((k) => [k.id, k.label]));
export const OUTCOME: Record<AdminReport["status"], string> = {
  open: "Open",
  refunded: "Full refund",
  part_refunded: "Part refund",
  rejected: "No refund",
};

export function ReportRows({ reports, empty = "No reports." }: { reports: AdminReport[]; empty?: string }) {
  if (!reports.length) return <Empty text={empty} />;
  return (
    <ul className="mt-3 space-y-2">
      {reports.map((r) => (
        <li key={r.id}>
          <Link href={`/admin/reports/${r.id}`} className={`block bg-card p-3.5 text-card-text ${r.status !== "open" ? "opacity-70" : ""}`}>
            <div className="flex items-start justify-between gap-3">
              <b className="min-w-0 truncate text-[12px]">
                Case {r.no} · {KIND[r.kind] ?? r.kind}
              </b>
              <Badge strong={r.status === "open"}>{r.returning ? "Return" : OUTCOME[r.status]}</Badge>
            </div>
            <p className="truncate pt-1 text-[11px] text-card-muted">
              {r.title} · {r.client} → {r.shopper} · {day(r.at)}
            </p>
            {r.status === "open" && (r.answerBy || r.wrote.client || r.wrote.shopper) && (
              <p className={`pt-1 text-[11px] ${r.late ? "font-semibold text-card-down" : ""}`}>
                {r.wrote.client && r.wrote.shopper ? "Both wrote" : r.wrote.client ? "Client wrote" : r.wrote.shopper ? "Shopper wrote" : ""}
                {(r.wrote.client || r.wrote.shopper) && r.answerBy && " · "}
                {r.answerBy && (
                  <>
                    {r.late ? "Late, answer was due" : "Answer by"} <LocalTime iso={r.answerBy} look="time" />
                  </>
                )}
              </p>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}
