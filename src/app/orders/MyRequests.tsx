"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { END_LABELS, initials, timeLeft } from "@/lib/chats";
import type { MyRequest, Quote } from "@/lib/requests";
import { createClient } from "@/lib/supabase/client";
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

// still going: waiting for quotes, or a deal that's open
const isCurrent = (r: MyRequest) => (r.deal ? r.deal.status === "active" : r.status === "open" || r.status === "quoted");

function badge(r: MyRequest) {
  if (!r.deal) return STATUS[r.status];
  if (r.deal.status === "active") return "In progress";
  if (r.deal.status === "completed") return "Finished";
  if (r.deal.status === "refunded") return "Refunded";
  return "Cancelled";
}

const outline = "border border-card-accent px-3 py-2 text-[12.5px] font-semibold text-card-heading disabled:opacity-60";
const solid = "bg-card-accent px-3 py-2 text-[12.5px] font-semibold text-card-accent-text disabled:opacity-60";

// Your requests, with the quotes shoppers sent to compare and accept.
export function MyRequests({ requests }: { requests: MyRequest[] }) {
  const [accepting, setAccepting] = useState<{ request: MyRequest; quote: Quote } | null>(null);
  const [showAll, setShowAll] = useState(false);

  if (!requests.length) {
    return (
      <p className="mt-1.5 bg-card p-4 text-[12.5px] text-card-muted">
        No requests yet.{" "}
        <Link href="/request" className="font-semibold text-card-heading underline underline-offset-2">
          Request a piece
        </Link>
      </p>
    );
  }

  // current ones first; finished, cancelled and closed ones tucked away below
  const current = requests.filter(isCurrent);
  // all past orders, the 5 most recent first, the rest behind "Show more"
  const past = requests.filter((r) => !isCurrent(r));

  return (
    <>
      {current.length ? (
        <ul className="mt-1.5 space-y-2.5">
          {current.map((r) => (
            <RequestCard key={r.id} request={r} onAccept={(quote) => setAccepting({ request: r, quote })} />
          ))}
        </ul>
      ) : (
        <p className="mt-1.5 bg-card p-4 text-[12.5px] text-card-muted">
          Nothing in progress.{" "}
          <Link href="/request" className="font-semibold text-card-heading underline underline-offset-2">
            Request a piece
          </Link>
        </p>
      )}
      {past.length > 0 && (
        <details className="group mt-4">
          <summary className="flex cursor-pointer list-none items-center justify-between border border-line px-3 py-2.5 text-[12.5px] font-semibold text-heading">
            Past orders ({past.length})
            <span className="text-[11px] font-normal text-text group-open:hidden">Show</span>
            <span className="hidden text-[11px] font-normal text-text group-open:inline">Hide</span>
          </summary>
          <ul className="mt-2 space-y-2">
            {(showAll ? past : past.slice(0, PAST_SHOWN)).map((r) => (
              <RequestCard key={r.id} request={r} onAccept={() => {}} />
            ))}
          </ul>
          {!showAll && past.length > PAST_SHOWN && (
            <button type="button" onClick={() => setShowAll(true)} className="mt-2 h-10 w-full border border-line text-[12.5px] font-semibold text-heading">
              Show {past.length - PAST_SHOWN} more
            </button>
          )}
        </details>
      )}
      {accepting && <AcceptBox {...accepting} onClose={() => setAccepting(null)} />}
    </>
  );
}

function RequestCard({ request: r, onAccept }: { request: MyRequest; onAccept: (q: Quote) => void }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const open = !r.deal && (r.status === "open" || r.status === "quoted");
  const live = isCurrent(r);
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

  return (
    <li className="bg-card text-card-text">
      <div className="flex items-start justify-between gap-3 px-4 pt-3.5">
        <div className="min-w-0">
          <p className="text-[14px] font-semibold leading-tight">{r.title}</p>
          <p className="pt-0.5 text-[11.5px] text-card-muted">
            {r.details ? `${r.details} · ` : ""}Requested {new Date(r.createdAt).toLocaleDateString()}
          </p>
          <p className="pt-0.5 text-[11.5px] text-card-muted">Sent to {r.toShopper ?? "any shopper"}</p>
        </div>
        <span
          className={`flex-none px-2 py-0.5 text-[10.5px] font-bold uppercase ${live ? "bg-card-accent text-card-accent-text" : "border border-card-muted/40 text-card-muted"}`}
        >
          {badge(r)}
        </span>
      </div>
      {r.deal && r.deal.status !== "active" && (
        <p className="px-4 pt-1.5 text-[11.5px] text-card-muted">
          {r.deal.status === "completed" ? "Finished" : `Ended: ${(r.deal.endReason && END_LABELS[r.deal.endReason]) || r.deal.status}`}
          {r.deal.endedAt ? ` · ${new Date(r.deal.endedAt).toLocaleDateString()}` : ""}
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
        <p className="px-4 pt-2.5 text-[12px] text-card-muted">No quotes yet.</p>
      )}

      <div className="flex flex-wrap items-center gap-2 px-4 pb-3.5 pt-3">
        {r.deal &&
          (r.deal.status === "active" ? (
            <Link href={`/chats/${r.deal.id}`} className={solid}>
              Open deal chat
            </Link>
          ) : (
            <Link href={`/chats/${r.deal.id}`} className={outline}>
              View details
            </Link>
          ))}
        {open &&
          (confirm ? (
            <>
              <span className="text-[12px] text-card-muted">Cancel this request? Waiting quotes will be declined.</span>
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
        <p role="alert" className="px-4 pb-3 text-[12px] text-card-down">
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
        <span className="min-w-0 truncate text-[12.5px] font-semibold">{s?.name ?? "Shopper"}</span>
        <span className="flex-none text-[11px] text-card-muted">Withdrawn by the shopper</span>
      </li>
    );
  }
  return (
    <li className={`border border-line p-3 ${expired ? "opacity-60" : ""}`}>
      <div className="flex items-center gap-2.5">
        <span className="grid size-[30px] flex-none place-items-center overflow-hidden rounded-full bg-card-accent text-[10.5px] font-bold text-card-accent-text">
          {s?.photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={s.photo} alt="" className="size-full object-cover" />
          ) : (
            initials(s?.name ?? "?")
          )}
        </span>
        <span className="min-w-0 flex-1">
          {s ? (
            <Link href={`/shoppers/${s.handle}`} className="flex items-center gap-1.5 truncate text-[13px] font-semibold text-card-heading">
              <span className="truncate">{s.name}</span> {s.vetted ? <VettedBadge icon /> : <NewBadge />}
            </Link>
          ) : (
            <b className="block text-[13px]">Shopper</b>
          )}
          <small className="block truncate text-[11px] text-card-muted">
            {s ? `${s.city} · ${s.rating !== null ? `★ ${s.rating.toFixed(1)}` : "New"} · ${s.finds} finds` : ""}
          </small>
        </span>
        <span className="flex-none text-right">
          <b className="block text-[15px] text-card-heading">{q.totalLabel}</b>
          {(cheapest || q.updated) && (
            <small className="block text-[10px] font-bold uppercase text-card-muted">{[q.updated && "Updated", cheapest && "Lowest"].filter(Boolean).join(" · ")}</small>
          )}
        </span>
      </div>
      <p className="pt-2 text-[11.5px] text-card-muted">
        Item {q.itemPrice.toFixed(2)} · Fee {q.fee.toFixed(2)} · Shipping {q.shipping.toFixed(2)} {q.currency}
      </p>
      {q.note && <p className="pt-1 text-[12px]">&ldquo;{q.note}&rdquo;</p>}
      <div className="flex items-center justify-between gap-2 pt-2.5">
        <span suppressHydrationWarning className="text-[11px] text-card-muted">{expired ? "Expired. The shopper can renew it." : `Open for ${timeLeft(q.expiresAt, 0)}`}</span>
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
    const { data, error } = await createClient().rpc("accept_quote", { p_quote: quote.id });
    if (error || !data) {
      setBusy(false);
      return setError(error?.message ?? "Couldn't accept. Try again.");
    }
    router.push(`/chats/${data}`);
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Accept quote" className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4">
      <div className="w-full max-w-[400px] bg-card p-5 text-card-text">
        <h2 className="text-[16px] font-semibold text-card-heading">Accept {quote.shopper?.name ?? "this"}&apos;s quote</h2>
        <p className="pt-1 text-[12.5px] text-card-muted">
          {request.title} · <b className="text-card-heading">{quote.totalLabel}</b>
        </p>
        <div className="mt-3">
          <RulesBox title="Deal rules" rules={CLIENT_RULES} agreed={agreed} onAgree={setAgreed} />
        </div>
        {others > 0 && (
          <p className="pt-2 text-[11.5px] text-card-muted">
            Your other {others === 1 ? "quote" : `${others} quotes`} on this request will be declined.
          </p>
        )}
        {error && (
          <p role="alert" className="pt-2 text-[12px] text-card-down">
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
