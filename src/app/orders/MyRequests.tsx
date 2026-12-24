"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { refreshBadges } from "@/lib/badges";
import { END_LABELS, initials, timeLeft } from "@/lib/chats";
import type { MyRequest, Quote } from "@/lib/requests";
import { createClient } from "@/lib/supabase/client";
import { useOnLeave } from "@/lib/use-on-leave";
import { LocalTime } from "@/components/ui/LocalTime";
import { ItemPhoto } from "@/components/ui/ItemPhoto";
import { CLIENT_RULES, RulesBox } from "@/components/ui/RulesBox";
import { NewBadge, VettedBadge } from "@/components/ui/VettedBadge";

const STATUS: Record<MyRequest["status"], string> = {
  open: "Waiting for quotes",
  quoted: "Quotes in",
  accepted: "In progress",
  cancelled: "Cancelled",
  closed: "Closed",
};

const PAST_SHOWN = 5;

// Requests: still taking quotes (active), or history (cancelled, closed).
// Orders: a request whose quote was accepted (a deal): in progress, or past.
const isOpenRequest = (r: MyRequest) => !r.deal && (r.status === "open" || r.status === "quoted");
const isLiveOrder = (r: MyRequest) => r.deal?.status === "active";

function badge(r: MyRequest, asRequest: boolean) {
  if (!r.deal) return STATUS[r.status];
  if (asRequest) return "Accepted";
  if (r.deal.status === "active") return "In progress";
  if (r.deal.status === "completed") return "Finished";
  if (r.deal.status === "refunded") return "Refunded";
  return "Cancelled";
}

const outline = "border border-card-accent px-3 py-2 text-[12px] font-semibold text-card-heading disabled:opacity-60";
const solid = "bg-card-accent px-3 py-2 text-[12px] font-semibold text-card-accent-text disabled:opacity-60";

// Two tabs: Requests (with the quotes to compare and accept) and Orders.
export function MyRequests({ requests }: { requests: MyRequest[] }) {
  const [accepting, setAccepting] = useState<{ request: MyRequest; quote: Quote } | null>(null);
  useOnLeave(() => setAccepting(null));
  const params = useSearchParams();
  const [tab, setTab] = useState<"requests" | "orders">(params.get("tab") === "orders" ? "orders" : "requests");

  const active = requests.filter(isOpenRequest);
  const doneRequests = requests.filter((r) => !r.deal && !isOpenRequest(r)); // accepted ones live in Orders
  const orders = requests.filter((r) => r.deal);
  const live = orders.filter(isLiveOrder);
  const pastOrders = orders.filter((r) => !isLiveOrder(r));
  const asRequest = tab === "requests";

  const empty = (text: string) => (
    <p className="mt-2 bg-card p-4 text-[12px] text-card-muted">
      {text}{" "}
      <Link href="/request" className="font-semibold text-card-heading underline underline-offset-2">
        Request a piece
      </Link>
    </p>
  );
  const card = (r: MyRequest) => (
    <RequestCard key={r.id} request={r} asRequest={asRequest} onAccept={(quote) => setAccepting({ request: r, quote })} />
  );

  return (
    <>
      <nav className="mt-5 grid grid-cols-2 border border-line">
        {(
          [
            ["requests", `Requests (${active.length})`],
            ["orders", `Orders (${live.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            aria-pressed={tab === id}
            className={`h-9 text-[12px] font-semibold ${tab === id ? "bg-accent text-accent-text" : "text-heading"}`}
          >
            {label}
          </button>
        ))}
      </nav>

      {tab === "requests" ? (
        <>
          <h2 className="mt-4 text-[10px] font-medium uppercase text-text">Active</h2>
          {active.length ? <ul className="mt-1.5 space-y-2.5">{active.map(card)}</ul> : empty("No active requests.")}
          <Past label="History" items={doneRequests} render={card} />
        </>
      ) : (
        <>
          <h2 className="mt-4 text-[10px] font-medium uppercase text-text">In progress</h2>
          {live.length ? <ul className="mt-1.5 space-y-2.5">{live.map(card)}</ul> : empty("Nothing in progress.")}
          <Past label="History" items={pastOrders} render={card} />
        </>
      )}
      {accepting && <AcceptBox {...accepting} onClose={() => setAccepting(null)} />}
    </>
  );
}

// a folded list of finished items, 5 at a time
function Past({ label, items, render }: { label: string; items: MyRequest[]; render: (r: MyRequest) => React.ReactNode }) {
  const [showAll, setShowAll] = useState(false);
  if (!items.length) return null;
  return (
    <details className="group mt-4">
      <summary className="flex cursor-pointer list-none items-center justify-between border border-line px-3 py-2.5 text-[12px] font-semibold text-heading">
        {label} ({items.length})
        <span className="text-[10px] font-normal text-text group-open:hidden">Show</span>
        <span className="hidden text-[10px] font-normal text-text group-open:inline">Hide</span>
      </summary>
      <ul className="mt-2 space-y-2 opacity-80">{(showAll ? items : items.slice(0, PAST_SHOWN)).map(render)}</ul>
      {!showAll && items.length > PAST_SHOWN && (
        <button type="button" onClick={() => setShowAll(true)} className="mt-2 h-9 w-full border border-line text-[12px] font-semibold text-heading">
          Show {items.length - PAST_SHOWN} more
        </button>
      )}
    </details>
  );
}

function RequestCard({ request: r, asRequest, onAccept }: { request: MyRequest; asRequest: boolean; onAccept: (q: Quote) => void }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const open = !r.deal && (r.status === "open" || r.status === "quoted");
  const live = asRequest ? open : isLiveOrder(r);
  const waiting = r.quotes.filter((q) => q.status === "pending");

  async function cancel() {
    setBusy(true);
    setError("");
    const { error } = await createClient().from("requests").update({ status: "cancelled" }).eq("id", r.id);
    setBusy(false);
    if (error) return setError("Couldn't cancel. Try again.");
    setConfirm(false);
    router.refresh();
  }

  async function keep() {
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("keep_request", { p_request: r.id });
    setBusy(false);
    if (error) return setError(error.message);
    refreshBadges();
    router.refresh();
  }

  return (
    <li className="bg-card text-card-text">
      {/* no quote accepted for 2 weeks: keep it, or it closes */}
      {open && r.closesAt && (
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <p className="text-[12px] font-semibold">
            Still want this?{" "}
            <span className="block text-[11px] font-normal text-card-muted">
              Closes <LocalTime iso={r.closesAt} look="date" /> unless you keep it.
            </span>
          </p>
          <button type="button" onClick={keep} disabled={busy} className={`flex-none ${solid}`}>
            Keep it open
          </button>
        </div>
      )}
      <div className="flex items-start justify-between gap-3 px-4 pt-3.5">
        {r.photo && (
          // started from an item: show its picture
          <ItemPhoto src={r.photo} px={48} className="size-12 flex-none" />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold leading-tight">{r.title}</p>
          <p className="pt-0.5 text-[11px] text-card-muted">
            {r.details ? `${r.details} · ` : ""}Requested <LocalTime iso={r.createdAt} look="date" />
          </p>
          {asRequest
            ? live && <p className="pt-0.5 text-[11px] text-card-muted">Sent to {r.toShopper ?? "any shopper"}</p>
            : r.acceptedFrom && <p className="pt-0.5 text-[11px] text-card-muted">Accepted {r.acceptedFrom}&apos;s quote</p>}
        </div>
        <span
          className={`flex-none px-2 py-0.5 text-[10px] font-bold uppercase ${live ? "bg-card-accent text-card-accent-text" : "border border-card-muted/40 text-card-muted"}`}
        >
          {badge(r, asRequest)}
        </span>
      </div>
      {!asRequest && r.deal && r.deal.status !== "active" && (
        <p className="px-4 pt-1.5 text-[11px] text-card-muted">
          {r.deal.status === "completed" ? "Finished" : `Ended: ${(r.deal.endReason && END_LABELS[r.deal.endReason]) || r.deal.status}`}
          {r.deal.endedAt && (
            <>
              {" "}
              · <LocalTime iso={r.deal.endedAt} look="date" />
            </>
          )}
        </p>
      )}

      {/* quotes to compare */}
      {open && r.quotes.length > 0 && (
        <ul className="mt-3 space-y-2 px-4">
          {r.quotes.map((q) => (
            <QuoteCard key={q.id} quote={q} cheapest={waiting.length > 1 && q.id === waiting[0].id} onAccept={() => onAccept(q)} />
          ))}
        </ul>
      )}
      {open && r.quotes.length === 0 && (
        <p className="px-4 pt-2.5 text-[11px] text-card-muted">No quotes yet.</p>
      )}

      <div className="flex flex-wrap items-center gap-2 px-4 pb-3.5 pt-3">
        {r.deal &&
          (r.deal.status === "active" && r.deal.stage === "delivered" && !asRequest ? (
            // delivered: the client's last step, in plain sight
            <Link href={`/chats/${r.deal.id}`} className={solid}>
              Arrived? Rate and finish
            </Link>
          ) : r.deal.status === "active" ? (
            <Link href={`/chats/${r.deal.id}`} className={asRequest ? outline : solid}>
              Open chat
            </Link>
          ) : (
            <Link href={`/chats/${r.deal.id}`} className={outline}>
              View chat
            </Link>
          ))}
        {open &&
          (confirm ? (
            <>
              <span className="text-[11px] text-card-muted">Cancel this request? Waiting quotes will be declined.</span>
              <button type="button" onClick={cancel} disabled={busy} className={solid}>
                {busy ? "Cancelling…" : "Yes, cancel"}
              </button>
              <button type="button" onClick={() => setConfirm(false)} className={outline}>
                Keep it
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirm(true)} className={outline}>
              Cancel request
            </button>
          ))}
      </div>
      {error && (
        <p role="alert" className="px-4 pb-3 text-[11px] text-card-down">
          {error}
        </p>
      )}
    </li>
  );
}

function QuoteCard({ quote: q, cheapest, onAccept }: { quote: Quote; cheapest: boolean; onAccept: () => void }) {
  const expired = q.status === "expired";
  const s = q.shopper;
  // withdrawn: a faded line instead of vanishing, so the client knows what happened
  if (q.status === "withdrawn") {
    return (
      <li className="flex items-center justify-between gap-2 border border-line px-3 py-2.5 opacity-60">
        <span className="min-w-0 truncate text-[12px] font-semibold">{s?.name ?? "Shopper"}</span>
        <span className="flex-none text-[10px] text-card-muted">Withdrawn by the shopper</span>
      </li>
    );
  }
  return (
    <li className={`border border-line p-3 ${expired ? "opacity-60" : ""}`}>
      <div className="flex items-center gap-2.5">
        <span className="grid size-[30px] flex-none place-items-center overflow-hidden rounded-full bg-card-accent text-[10px] font-bold text-card-accent-text">
          {s?.photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={s.photo} alt="" className="size-full object-cover" />
          ) : (
            initials(s?.name ?? "?")
          )}
        </span>
        <span className="min-w-0 flex-1">
          {s ? (
            <Link href={`/shoppers/${s.handle}`} className="flex items-center gap-1.5 truncate text-[12px] font-semibold text-card-heading">
              <span className="truncate">{s.name}</span> {s.vetted ? <VettedBadge icon /> : <NewBadge />}
            </Link>
          ) : (
            <b className="block text-[12px]">Shopper</b>
          )}
          <small className="block truncate text-[10px] text-card-muted">
            {s ? `${s.city} · ${s.rating !== null ? `★ ${s.rating.toFixed(1)}` : "New"} · ${s.finds} finds` : ""}
          </small>
        </span>
        <span className="flex-none text-right">
          <b className="block text-[14px] text-card-heading">{q.totalLabel}</b>
          {(cheapest || q.updated) && (
            <small className="block text-[10px] font-bold uppercase text-card-muted">{[q.updated && "Updated", cheapest && "Lowest"].filter(Boolean).join(" · ")}</small>
          )}
        </span>
      </div>
      <p className="pt-2 text-[11px] text-card-muted">
        Item {q.itemPrice.toFixed(2)} · Fee {q.fee.toFixed(2)} · Shipping {q.shipping.toFixed(2)} {q.currency}
      </p>
      {q.note && <p className="pt-1 text-[11px]">&ldquo;{q.note}&rdquo;</p>}
      <div className="flex items-center justify-between gap-2 pt-2.5">
        <span suppressHydrationWarning className="text-[10px] text-card-muted">{expired ? "Expired. The shopper can renew it." : `Open for ${timeLeft(q.expiresAt, 0)}`}</span>
        {!expired && (
          <button type="button" onClick={onAccept} className={solid}>
            Accept quote
          </button>
        )}
      </div>
    </li>
  );
}

// the rules box: tick to agree, then the deal chat opens
function AcceptBox({ request, quote, onClose }: { request: MyRequest; quote: Quote; onClose: () => void }) {
  const router = useRouter();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const others = request.quotes.filter((q) => q.id !== quote.id && q.status !== "withdrawn").length;

  async function accept() {
    setBusy(true);
    setError("");
    const { data, error } = await createClient().rpc("accept_quote", { p_quote: quote.id, p_total: quote.total });
    if (error || !data) {
      setBusy(false);
      return setError(error?.message ?? "Couldn't accept. Try again.");
    }
    router.push(`/chats/${data}`);
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Accept quote" className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4">
      <div className="w-full max-w-[400px] bg-card p-5 text-card-text">
        <h2 className="text-[14px] font-semibold text-card-heading">Accept {quote.shopper?.name ?? "this"}&apos;s quote</h2>
        <p className="pt-1 text-[12px] text-card-muted">
          {request.title} · <b className="text-card-heading">{quote.totalLabel}</b>
        </p>
        <div className="mt-3">
          <RulesBox title="Deal rules" rules={CLIENT_RULES} agreed={agreed} onAgree={setAgreed} />
        </div>
        {others > 0 && (
          <p className="pt-2 text-[11px] text-card-muted">
            Your other {others === 1 ? "quote" : `${others} quotes`} on this request will be declined.
          </p>
        )}
        {error && (
          <p role="alert" className="pt-2 text-[11px] text-card-down">
            {error}
          </p>
        )}
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={accept} disabled={!agreed || busy} className={`${solid} flex-1 py-2.5`}>
            {busy ? "Accepting…" : "Accept and open chat"}
          </button>
          <button type="button" onClick={onClose} disabled={busy} className={`${outline} py-2.5`}>
            Back
          </button>
        </div>
      </div>
    </div>
  );
}
