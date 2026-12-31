import type { Metadata } from "next";
import Link from "next/link";
import { getAdminDeal, getHeldDeals } from "@/lib/admin";
import { LocalTime } from "@/components/ui/LocalTime";
import { DEAL_STAGES, END_LABELS, stageName } from "@/lib/chats";
import { CONDITIONS } from "@/lib/deals";
import { AdminPage, Badge, Title } from "../../shared";
import { HeldDecision } from "../../reports/HeldDecision";
import { BuyingCard } from "./BuyingCard";
import { MoneyCard } from "./MoneyCard";
import { PriceCard } from "./PriceCard";
import { ReceiptCard } from "./ReceiptCard";
import { ShipCard } from "./ShipCard";

export const metadata: Metadata = { title: "Deal" };

const BUYER = "Item bought by"; // highlighted: when it's us, our team has to pay the store

// One deal and its whole chat, read only.
export default function Page({ params }: PageProps<"/admin/deals/[id]">) {
  return (
    <AdminPage>
      <Link href="/admin/deals" className="text-[11px] font-medium text-text underline underline-offset-2">
        ‹ Deals
      </Link>
      <Deal params={params} />
    </AdminPage>
  );
}

async function Deal({ params }: { params: PageProps<"/admin/deals/[id]">["params"] }) {
  const { id } = await params;
  const d = await getAdminDeal(id);
  if (!d) return <p className="pt-6 text-[12px] text-heading">Deal not found.</p>;
  const [held] = await getHeldDeals(id); // the shopper is suspended: for us to decide
  const facts: [string, string | null][] = [
    ["Client", d.client],
    ["Shopper", d.shopper],
    [d.paid, d.total],
    [BUYER, d.buyer && (d.buyer === "company" ? "US" : "SHOPPER")],
    ["Size", d.request?.size ?? null],
    ["Condition", d.request ? (CONDITIONS[d.request.condition] ?? d.request.condition) : null],
    ["Ship to", d.address ?? d.request?.ship_to ?? null],
    ["Speed", d.express ? "Express" : null],
    ["Tracking", d.tracking],
  ];
  // what still has to happen before the rest of the money moves
  const needs =
    d.status !== "completed" || !d.money
      ? null
      : d.receipts[0]?.status !== "approved"
        ? "the item receipt to be approved"
        : d.money.shipping > 0 && (d.buyer === "company" ? d.buying?.label === null : d.ship?.status !== "approved")
          ? d.buyer === "company" ? "what the label cost" : "the shipping receipt to be approved"
          : null;
  const who = (sender: string | null) => (sender === d.clientId ? d.client : sender === d.shopperId ? d.shopper : "Team");

  return (
    <>
      <div className="mt-3 flex items-start justify-between gap-3">
        <Title>{d.title}</Title>
      </div>
      {/* while it's open, the bar below says the stage */}
      <div className="mt-2 flex flex-wrap gap-1.5 empty:hidden">
        {d.status !== "active" && <Badge on="page">{(d.endReason && END_LABELS[d.endReason]) || d.status}</Badge>}
        {d.flag && (
          <Badge strong on="page">
            {d.flag}
          </Badge>
        )}
      </div>

      {held && (
        <div className="mt-3 bg-card p-3 text-card-text">
          <b className="text-[11px]">The shopper is suspended. Nobody gets paid until you decide.</b>
          <HeldDecision deal={held} />
        </div>
      )}

      {/* the stages, as a square bar */}
      <ol className="mt-3 grid grid-cols-5 gap-px bg-line">
        {DEAL_STAGES.map((s, i) => (
          <li key={s} className={`py-1.5 text-center text-[10px] font-semibold uppercase ${i <= d.stageIndex ? "bg-accent text-accent-text" : "bg-bg text-text"}`}>
            {stageName(i, d.reviewing)}
          </li>
        ))}
      </ol>

      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 bg-card p-3.5 text-card-text">
        {facts
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="min-w-0">
              <dt className={`text-[10px] uppercase ${k === BUYER ? "font-bold text-card-heading" : "font-medium text-card-muted"}`}>{k}</dt>
              <dd className={k === BUYER ? `mt-1 w-fit border-2 border-card-accent px-3 py-1 text-[14px] font-bold leading-none tracking-wide ${v === "US" ? "bg-card-accent text-card-accent-text" : "text-card-heading"}` : `text-[11px] ${k === "Ship to" ? "break-words" : "truncate"}`}>{v}</dd>
            </div>
          ))}
      </dl>

      {d.newPrice && <PriceCard ask={d.newPrice} />}
      {d.buying && d.money && (!held || held.shipped) && ["active", "completed"].includes(d.status) && <BuyingCard deal={d.id} buying={d.buying} item={d.money.item} shipping={d.money.shipping} estimate={d.shipEstimate} express={d.express} step={d.status !== "active" || d.stageIndex > 2 ? "after" : d.stageIndex === 2 && !d.reviewing ? "ship" : "before"} priceWaits={d.status === "active" && d.newPrice?.status === "asked"} />}
      {d.money && <MoneyCard deal={d.id} money={d.money} needs={needs} />}
      {d.ship && <ShipCard deal={d.id} ship={d.ship} quoted={d.money?.shipping ?? null} waits={d.status === "active" && d.stageIndex === 2 && !!d.ship.sent && d.ship.status !== "approved"} holds={d.ship.status !== "approved" && ["active", "completed"].includes(d.status) && !!d.money && !d.money.moves.some((m) => m.kind === "payout")} />}
      {d.receipts.map((r) => (
        <ReceiptCard key={r.id} r={r} />
      ))}

      <h2 className="mt-5 text-[10px] font-medium uppercase text-text">Chat ({d.messages.length})</h2>
      <ol className="mt-2 space-y-1.5">
        {d.messages.map((m) =>
          m.kind === "system" ? (
            <li key={m.id} className="py-1 text-center text-[10px] text-text/70">
              {m.body}
            </li>
          ) : (
            <li key={m.id} className={`max-w-[85%] p-2.5 ${m.sender_id === d.clientId ? "bg-card text-card-text" : "ml-auto bg-dock text-white"}`}>
              <small className="block text-[10px] font-semibold uppercase opacity-60">
                {who(m.sender_id)} · <LocalTime iso={m.created_at} />
              </small>
              <p className="whitespace-pre-wrap text-[11px]">{m.body}</p>
            </li>
          ),
        )}
      </ol>
    </>
  );
}
