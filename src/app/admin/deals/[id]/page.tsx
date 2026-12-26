import type { Metadata } from "next";
import Link from "next/link";
import { getAdminDeal } from "@/lib/admin";
import { LocalTime } from "@/components/ui/LocalTime";
import { DEAL_STAGES, END_LABELS, stageName } from "@/lib/chats";
import { CONDITIONS } from "@/lib/deals";
import { AdminPage, Badge, Title } from "../../shared";
import { ReceiptCard } from "./ReceiptCard";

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
  const facts: [string, string | null][] = [
    ["Client", d.client],
    ["Shopper", d.shopper],
    [d.paid, d.total],
    [BUYER, d.buyer && (d.buyer === "company" ? "US" : "SHOPPER")],
    ["Size", d.request?.size ?? null],
    ["Condition", d.request ? (CONDITIONS[d.request.condition] ?? d.request.condition) : null],
    ["Ship to", d.address ?? d.request?.ship_to ?? null],
    ["Tracking", d.tracking],
  ];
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
