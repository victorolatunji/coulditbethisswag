import { LocalTime } from "@/components/ui/LocalTime";
import type { NewPrice } from "@/lib/admin";
import { cad } from "@/lib/pay-words";

const STATUS = { asked: "Waiting for the client", accepted: "Accepted", declined: "Client said no", withdrawn: "Taken back", expired: "No answer" };

// The shopper asked for a new item price before buying, with proof. The client decides.
export function PriceCard({ ask }: { ask: NewPrice }) {
  return (
    <div className={`mt-2 bg-card p-3 text-card-text ${ask.status === "asked" ? "" : "opacity-70"}`}>
      <div className="flex items-start justify-between gap-3">
        <b className="text-[11px]">New price asked</b>
        <span className="flex-none border border-card-muted/40 px-2 py-0.5 text-[10px] font-bold uppercase text-card-muted">{STATUS[ask.status]}</span>
      </div>
      <p className="mt-1.5 text-[11px]">
        <s className="text-card-muted">{cad(ask.old)}</s> <b>{cad(ask.price)}</b>
        <span className="text-card-muted">
          {" "}
          · <LocalTime iso={ask.at} />
        </span>
      </p>
      {ask.times > 0 && (
        <p className="mt-1 text-[11px] text-card-muted">
          This shopper raised a price on <b className="text-card-text">{ask.times === 1 ? "1 deal" : `${ask.times} deals`}</b> so far.
        </p>
      )}
      <p className="mt-1.5 border-l-2 border-card-accent pl-2.5 text-[11px] [overflow-wrap:anywhere]">{ask.why}</p>
      {ask.proof && (
        <a href={ask.proof} target="_blank" rel="noopener noreferrer" className="mt-2 block w-fit text-[11px] font-semibold text-card-heading underline underline-offset-2">
          See the proof
        </a>
      )}
    </div>
  );
}
