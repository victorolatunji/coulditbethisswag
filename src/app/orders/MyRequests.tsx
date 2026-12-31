"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { refreshBadges } from "@/lib/badges";
import { END_LABELS, initials, timeLeft } from "@/lib/chats";
import { cad, isAbroad, PAY_IN_CAD } from "@/lib/pay-words";
import type { MyRequest, Quote } from "@/lib/requests";
import { createClient } from "@/lib/supabase/client";
import { useOnLeave } from "@/lib/use-on-leave";
import { LocalTime } from "@/components/ui/LocalTime";
import { ReviewNote } from "@/components/ui/ReviewNote";
import { ItemPhoto } from "@/components/ui/ItemPhoto";
import { CLIENT_RULES, payRules, RulesBox } from "@/components/ui/RulesBox";
import { NewBadge, VettedBadge } from "@/components/ui/VettedBadge";

const STATUS: Record<MyRequest["status"], string> = {
  review: "In review",
  declined: "Not approved",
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
// still on the client's mind: open ones, one our team is looking at, and one we
// said no to until they put it away
const isActiveRequest = (r: MyRequest) => isOpenRequest(r) || r.status === "review" || r.status === "declined";
const isLiveOrder = (r: MyRequest) => r.deal?.status === "active";

function badge(r: MyRequest, asRequest: boolean) {
  if (!r.deal) return isOpenRequest(r) && r.turnedDown ? "Turned down" : STATUS[r.status];
  if (asRequest) return "Accepted";
  if (r.deal.status === "active") return "In progress";
  if (r.deal.status === "completed") return "Finished";
  if (r.deal.status === "refunded") return "Refunded";
  return "Cancelled";
}

const outline = "border border-card-accent px-3 py-2 text-[11px] font-semibold text-card-heading disabled:opacity-60";
const solid = "bg-card-accent px-3 py-2 text-[11px] font-semibold text-card-accent-text disabled:opacity-60";

// back from the pay page without a deal: what happened
const PAY_NOTES: Record<string, string> = {
  back: "That quote changed or closed while you were paying, so the deal didn't start. Your money goes back to your card.",
  soon: "We're confirming your payment. Your deal opens here in a moment, so don't pay again.",
};

// Two tabs: Requests (with the quotes to compare and accept) and Orders.
// `payments`: the client pays when they accept.
export function MyRequests({ requests, payments }: { requests: MyRequest[]; payments: boolean }) {
  const [accepting, setAccepting] = useState<{ request: MyRequest; quote: Quote } | null>(null);
  useOnLeave(() => setAccepting(null));
  const params = useSearchParams();
  // a quote's alert opens its own request (?request=): straight to it on the page
  const wanted = params.get("request");
  useEffect(() => {
    if (wanted) document.getElementById(`request-${wanted}`)?.scrollIntoView({ block: "start" });
  }, [wanted]);
  // the address says which tab, so links to one and going back both land right
  const tab = params.get("tab") === "orders" ? "orders" : "requests";

  const active = requests.filter(isActiveRequest);
  const doneRequests = requests.filter((r) => !r.deal && !isActiveRequest(r)); // accepted ones live in Orders
  const orders = requests.filter((r) => r.deal);
  const live = orders.filter(isLiveOrder);
  const pastOrders = orders.filter((r) => !isLiveOrder(r));
  const asRequest = tab === "requests";
  const payNote = PAY_NOTES[params.get("pay") ?? ""];

  const empty = (text: string) => (
    <p className="mt-2 bg-card p-4 text-[11px] text-card-muted">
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
      {payNote && (
        <p role="status" className="mt-5 bg-card p-3 text-[11px] font-semibold text-card-heading">
          {payNote}
        </p>
      )}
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
            onClick={() => history.replaceState(null, "", id === "orders" ? "/orders?tab=orders" : "/orders")}
            aria-pressed={tab === id}
            className={`h-9 text-[11px] font-semibold ${tab === id ? "bg-accent text-accent-text" : "text-heading"}`}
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
      {accepting && <AcceptBox {...accepting} payments={payments} onClose={() => setAccepting(null)} />}
    </>
  );
}

// a folded list of finished items, 5 at a time
function Past({ label, items, render }: { label: string; items: MyRequest[]; render: (r: MyRequest) => React.ReactNode }) {
  const [showAll, setShowAll] = useState(false);
  if (!items.length) return null;
  return (
    <details className="group mt-4">
      <summary className="flex cursor-pointer list-none items-center justify-between border border-line px-3 py-2.5 text-[11px] font-semibold text-heading">
        {label} ({items.length})
        <span className="text-[10px] font-normal text-text group-open:hidden">Show</span>
        <span className="hidden text-[10px] font-normal text-text group-open:inline">Hide</span>
      </summary>
      <ul className="mt-2 space-y-2 opacity-80">{(showAll ? items : items.slice(0, PAST_SHOWN)).map(render)}</ul>
      {!showAll && items.length > PAST_SHOWN && (
        <button type="button" onClick={() => setShowAll(true)} className="mt-2 h-9 w-full border border-line text-[11px] font-semibold text-heading">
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
  const review = r.status === "review";
  const declined = r.status === "declined";
  const live = asRequest ? open || review : isLiveOrder(r);
  const waiting = r.quotes.filter((q) => q.status === "pending");

  async function cancel() {
    setBusy(true);
    setError("");
    const { error } = await createClient().from("requests").update({ status: "cancelled" }).eq("id", r.id);
    setBusy(false);
    if (error) return setError("Couldn't do that. Try again.");
    setConfirm(false);
    refreshBadges();
    router.refresh();
  }

  // the shopper it was sent to can't do it
  async function openToAll() {
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("open_request_to_all", { p_request: r.id });
    setBusy(false);
    if (error) return setError("Couldn't open it. Try again.");
    refreshBadges();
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
    <li id={`request-${r.id}`} className="scroll-mt-16 bg-card text-card-text">
      {/* no quote accepted for 2 weeks: keep it, or it closes */}
      {open && r.closesAt && (
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <p className="text-[11px] font-semibold">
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
          <p className="text-[12px] font-semibold leading-tight">{r.title}</p>
          <p className="pt-0.5 text-[11px] text-card-muted">
            {r.details ? `${r.details} · ` : ""}Requested <LocalTime iso={r.createdAt} look="date" />
          </p>
          {asRequest
            ? open && <p className="pt-0.5 text-[11px] text-card-muted">Sent to {r.toShopper ?? "any shopper"}</p>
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
        <p className="px-4 pt-2.5 text-[11px] text-card-muted">
          {r.turnedDown ? `${r.toShopper ?? "This shopper"} can't take this request. Open it to all shoppers, or cancel it.` : "No quotes yet."}
        </p>
      )}

      {review && (
        <div className="px-4 pt-2.5 text-[11px] text-card-muted">
          <p className="font-semibold text-card-text">Shoppers can&apos;t see this yet.</p>
          <p className="pt-0.5">
            <ReviewNote />
          </p>
        </div>
      )}
      {declined && <p className="px-4 pt-2.5 text-[11px] text-card-muted">We can&apos;t source this item.</p>}

      <div className="flex flex-wrap items-center gap-2 px-4 pb-3.5 pt-3">
        {review && !confirm && (
          <Link href={`/request?edit=${r.id}`} className={solid}>
            Edit
          </Link>
        )}
        {declined && (
          <>
            <Link href="/me?team" className={outline}>
              Message our team
            </Link>
            <button type="button" onClick={cancel} disabled={busy} className={outline}>
              {busy ? "Clearing…" : "Clear"}
            </button>
          </>
        )}
        {r.deal &&
          (r.deal.status === "active" && r.deal.stage === "delivered" && !asRequest ? (
            // delivered: the client's last step, in plain sight
            <Link href={`/chats/${r.deal.id}?confirm=1`} className={solid}>
              Confirm delivery and rate shopper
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
        {open && r.turnedDown && !confirm && (
          <button type="button" onClick={openToAll} disabled={busy} className={solid}>
            Open it to all shoppers
          </button>
        )}
        {(open || review) &&
          (confirm ? (
            <>
              <span className="text-[11px] text-card-muted">{review ? "Cancel this request?" : "Cancel this request? Waiting quotes will be declined."}</span>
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
        <span className="min-w-0 truncate text-[11px] font-semibold">{s?.name ?? "Shopper"}</span>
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
            <Link href={`/shoppers/${s.handle}`} className="flex items-center gap-1.5 truncate text-[11px] font-semibold text-card-heading">
              <span className="truncate">{s.name}</span> {s.vetted ? <VettedBadge icon /> : <NewBadge />}
            </Link>
          ) : (
            <b className="block text-[11px]">Shopper</b>
          )}
          <small className="block truncate text-[10px] text-card-muted">
            {s ? `${s.city} · ${s.rating !== null ? `★ ${s.rating.toFixed(1)}` : "New"} · ${s.finds} finds` : ""}
          </small>
        </span>
        <span className="flex-none text-right">
          <b className="block text-[13px] text-card-heading">{q.totalLabel}</b>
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

// what a quote comes to with our fees, from the database (my_quote_price)
type Price = {
  item_price: number;
  shopper_fee: number;
  shipping: number;
  service_fee: number;
  international_fee: number;
  total: number;
  currency: string;
  luxury: boolean;
};

// The rules box: tick to agree, then the deal chat opens. With payments on,
// it shows the full price first and goes to the pay page.
function AcceptBox({ request, quote, payments, onClose }: { request: MyRequest; quote: Quote; payments: boolean; onClose: () => void }) {
  const router = useRouter();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [price, setPrice] = useState<Price | null>(null);
  useEffect(() => {
    if (!payments) return;
    let here = true;
    createClient()
      .rpc("my_quote_price", { p_quote: quote.id })
      .then(({ data, error }) => {
        if (!here) return;
        if (error || !data) setError("Couldn't load the price. Close this and try again.");
        else if (data.currency !== "CAD") setError("Payments are in Canadian dollars. Ask the shopper to update this quote.");
        else setPrice(data as Price);
      });
    return () => {
      here = false;
    };
  }, [payments, quote.id]);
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

  // to Stripe's pay page; the deal starts when they come back from it
  async function pay() {
    setBusy(true);
    setError("");
    const answer = await fetch("/api/pay/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quote: quote.id, total: price!.total }),
    })
      .then((r) => r.json())
      .catch(() => null);
    if (answer?.url) return window.location.assign(answer.url);
    setBusy(false);
    setError(answer?.error ?? "Couldn't open the pay page. Try again.");
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Accept quote" className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4">
      <div className="max-h-[calc(100dvh-32px)] w-full max-w-[400px] overflow-y-auto bg-card p-5 text-card-text">
        <h2 className="text-[13px] font-semibold text-card-heading">Accept {quote.shopper?.name ?? "this"}&apos;s quote</h2>
        <p className="pt-1 text-[11px] text-card-muted">
          {request.title}
          {!payments && (
            <>
              {" "}
              · <b className="text-card-heading">{quote.totalLabel}</b>
            </>
          )}
        </p>
        {price && <PriceLines price={price} express={request.speed === "express"} />}
        {price && isAbroad(request.shipTo) && <p className="pt-2 text-[11px] font-semibold text-card-heading">{PAY_IN_CAD}</p>}
        <div className="mt-3">
          <RulesBox
            title="Deal rules"
            rules={payments ? payRules(price?.luxury ?? false) : CLIENT_RULES}
            agreed={agreed}
            onAgree={setAgreed}
          />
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
          {payments ? (
            <button type="button" onClick={pay} disabled={!agreed || busy || !price} className={`${solid} flex-1 py-2.5`}>
              {busy ? "One moment…" : price ? `Accept and pay ${cad(price.total)}` : "Accept and pay"}
            </button>
          ) : (
            <button type="button" onClick={accept} disabled={!agreed || busy} className={`${solid} flex-1 py-2.5`}>
              {busy ? "Accepting…" : "Accept and open chat"}
            </button>
          )}
          <button type="button" onClick={onClose} disabled={busy} className={`${outline} py-2.5`}>
            Back
          </button>
        </div>
      </div>
    </div>
  );
}

// every part of the price, before they pay
function PriceLines({ price, express }: { price: Price; express: boolean }) {
  const lines: [string, number][] = [
    ["Item", price.item_price],
    ["Shopper's fee", price.shopper_fee],
    [express ? "Express shipping" : "Shipping", price.shipping],
    ["Service fee", price.service_fee],
    ["International fee", price.international_fee],
  ];
  return (
    <dl className="mt-3 border border-line px-3 py-2 text-[11px]">
      {lines
        .filter(([, amount]) => Number(amount) > 0)
        .map(([name, amount]) => (
          <div key={name} className="flex justify-between py-0.5 text-card-muted">
            <dt>{name}</dt>
            <dd>{cad(amount)}</dd>
          </div>
        ))}
      <div className="mt-1 flex justify-between border-t border-line pt-1.5 font-semibold text-card-heading">
        <dt>Total</dt>
        <dd>{cad(price.total)}</dd>
      </div>
    </dl>
  );
}
