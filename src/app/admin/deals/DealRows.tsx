import Link from "next/link";
import type { AdminDeal } from "@/lib/admin";
import { Badge, day, Empty } from "../shared";

const ENDED: Record<string, string> = { completed: "Finished", cancelled: "Cancelled", refunded: "Refunded" };

// A list of deals: title, who, stage, and what needs us
export function DealRows({ deals, href = (d) => `/admin/deals/${d.id}`, empty = "No deals." }: { deals: AdminDeal[]; href?: (d: AdminDeal) => string; empty?: string }) {
  if (!deals.length) return <Empty text={empty} />;
  return (
    <ul className="mt-3 space-y-2">
      {deals.map((d) => (
        <li key={d.id}>
          <Link href={href(d)} className={`block bg-card p-3.5 text-card-text ${d.status !== "active" && !d.flag ? "opacity-70" : ""}`}>
            <div className="flex items-start justify-between gap-3">
              <b className="min-w-0 truncate text-[12px]">{d.title}</b>
              {d.flag ? <Badge strong>{d.flag}</Badge> : <Badge>{d.status === "active" ? d.stage : ENDED[d.status]}</Badge>}
            </div>
            <p className="truncate pt-1 text-[11px] text-card-muted">
              {d.client} → {d.shopper}
              {d.total ? ` · ${d.total}` : ""} · {day(d.at)}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
