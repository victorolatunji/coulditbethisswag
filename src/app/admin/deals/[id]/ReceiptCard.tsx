import type { AdminReceipt } from "@/lib/admin";
import { BOUGHT } from "@/lib/receipts";
import { Badge, day } from "../../shared";
import { ReceiptDecision } from "./ReceiptDecision";

const STATUS: Record<AdminReceipt["status"], string> = { waiting: "To check", approved: "Approved", again: "Asked for another", strike: "Strike" };

// What the shopper paid, next to what they quoted
export function ReceiptCard({ r }: { r: AdminReceipt }) {
  const facts: [string, string][] = [
    ["Quoted", r.quoted],
    ["Paid", r.gap === null ? r.paid : `${r.paid} (${r.gap > 0 ? "+" : ""}${r.gap}%)`],
    ["Bought", BOUGHT.find((b) => b.id === r.bought)?.label ?? r.bought],
  ];
  return (
    <div className={`mt-2 bg-card p-3 text-card-text ${r.status === "waiting" ? "" : "opacity-70"}`}>
      <div className="flex items-start justify-between gap-3">
        <b className="text-[11px]">
          Receipt <span className="font-normal text-card-muted">· {day(r.at)}</span>
        </b>
        <Badge strong={r.status === "waiting"}>{STATUS[r.status]}</Badge>
      </div>
      <dl className="mt-2 grid grid-cols-3 gap-x-3">
        {facts.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="truncate text-[10px] font-medium uppercase text-card-muted">{k}</dt>
            <dd className="text-[11px]">{v}</dd>
          </div>
        ))}
      </dl>
      {r.signs.length > 0 && (
        <div className="mt-2 border-l-2 border-card-down pl-2.5 text-[11px]">
          <b className="text-card-down">Look closer (signs, not proof)</b>
          <ul>
            {r.signs.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          {r.reason && <p className="pt-1">Shopper on the price: &ldquo;{r.reason}&rdquo;</p>}
        </div>
      )}
      <ul className="mt-2.5 grid grid-cols-5 gap-1.5 md:grid-cols-8">
        {r.files.map((f) => (
          <li key={f.url} className="min-w-0 text-[10px] text-card-muted">
            <a href={f.url} target="_blank" rel="noopener noreferrer" className="block">
              {f.pdf ? (
                <span className="grid aspect-square w-full place-items-center border border-card-muted/30 text-[11px] font-bold text-card-heading">PDF</span>
              ) : (
                // a private link that expires
                // eslint-disable-next-line @next/next/no-img-element
                <img src={f.url} alt={f.label} className="aspect-square w-full object-cover" />
              )}
            </a>
            {f.label}
          </li>
        ))}
      </ul>
      {r.note && <p className="mt-2 text-[11px] text-card-muted">Our note: {r.note}</p>}
      {r.status === "waiting" && <ReceiptDecision id={r.id} cad={r.cad} deal={r.deal} />}
    </div>
  );
}
