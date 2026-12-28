import Link from "next/link";
import { redirect } from "next/navigation";
import { ChooseUsername } from "./ChooseUsername";
import { ClearableRequest } from "./ClearableRequest";
import { MessageTeam } from "@/components/support/MessageTeam";
import { LocalTime } from "@/components/ui/LocalTime";
import { initials, timeLeft } from "@/lib/chats";
import { getUserId } from "@/lib/deals";
import { getMyShopper, type OpenRequest, type Quote } from "@/lib/requests";

// Pieces shared by the shopper pages.

export type MyQuote = Quote & { requestId: string; requestTitle: string; dealId: string | null };
export type Deal = {
  id: string;
  title: string;
  other: { name: string; photo: string | null };
  last: { body: string } | null;
  hold: string | null;
  status: "active" | "completed" | "cancelled" | "refunded";
  at: string;
};

const DEAL_END: Record<Deal["status"], string> = { active: "", completed: "Finished", cancelled: "Cancelled", refunded: "Refunded" };

const QUOTE_STATUS: Record<Quote["status"], string> = {
  pending: "Waiting",
  expired: "Expired",
  accepted: "Accepted",
  declined: "Declined",
  withdrawn: "Withdrawn",
};

// suspended: they can still appeal and write to our team
function Suspended() {
  return (
    <>
      <Notice text="Your shopper account is suspended." href="/shopper/profile" link="See why" />
      <MessageTeam side="shopper" className="mt-3" />
    </>
  );
}

// the same, as one line above what they can still look at
export function SuspendedLine() {
  return (
    <p className="mt-3 border border-line px-3 py-2 text-[11px] text-heading">
      Your shopper account is suspended.{" "}
      <Link href="/shopper/profile" className="font-semibold underline underline-offset-2">
        See why
      </Link>
    </p>
  );
}

// 2 strikes: no quoting for now, so no requests either
export function Paused({ until }: { until: string | null }) {
  return (
    <p className="mt-3 border border-line px-3 py-2 text-[11px] text-heading">
      Quoting paused{until && <> until <LocalTime iso={until} look="day" /></>}. You can{" "}
      <Link href="/shopper/profile" className="font-semibold underline underline-offset-2">
        appeal
      </Link>
      .
    </p>
  );
}

// signed in as a shopper? Otherwise the note to show instead.
// `suspendedToo`: pages a suspended shopper still needs (deals, chats, profile).
export async function shopperGate(next: string, suspendedToo = false): Promise<{ me: NonNullable<Awaited<ReturnType<typeof getMyShopper>>>; notice: null } | { me: null; notice: React.ReactNode }> {
  if (!(await getUserId())) {
    return { me: null, notice: <Notice text="Sign in with your shopper account." href={`/shopper/login?next=${next}`} link="Shopper sign in" /> };
  }
  const me = await getMyShopper();
  if (!me) redirect("/shopper/apply"); // not a shopper yet: the form, or how their application is going
  if (me.suspended && !suspendedToo) {
    return { me: null, notice: <Suspended /> };
  }
  // first visit: pick a username before anything else
  if (!me.handleChosen) return { me: null, notice: <ChooseUsername /> };
  return { me, notice: null };
}

export function Notice({ text, href, link }: { text: string; href?: string; link?: string }) {
  return (
    <div className="pt-7 md:mx-auto md:max-w-[400px]">
      <p className="text-[12px] text-heading">{text}</p>
      {href && link && (
        <Link href={href} className="mt-4 inline-flex h-9 items-center bg-accent px-4 text-[11px] font-semibold text-accent-text">
          {link}
        </Link>
      )}
    </div>
  );
}

export function PageTitle({ children, sub }: { children: React.ReactNode; sub?: string }) {
  return (
    <>
      <h1 className="font-display text-[14px] text-heading md:text-[16px]">{children}</h1>
      {sub && <p className="pt-0.5 text-[11px] text-text">{sub}</p>}
    </>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="mt-3 bg-card p-4 text-[11px] text-card-muted">{text}</p>;
}

export function RequestList({ requests, empty = "No open requests right now." }: { requests: OpenRequest[]; empty?: string }) {
  if (!requests.length) return <Empty text={empty} />;
  return (
    <ul className="mt-3 space-y-2">
      {requests.map((r) => {
        const card = (
          <Link href={`/shopper/requests/${r.id}`} className="block bg-card p-3.5 text-card-text">
            <div className={`flex items-start justify-between gap-3 ${r.toMe ? "" : "pr-6"}`}>
              <b className="text-[12px] leading-tight">{r.title}</b>
              {r.toMe && <span className="flex-none bg-card-accent px-2 py-0.5 text-[10px] font-bold uppercase text-card-accent-text">For you</span>}
            </div>
            <p className="pt-1 text-[11px] text-card-muted">{[r.world, r.details, r.shipTo && `to ${r.shipTo}`].filter(Boolean).join(" · ")}</p>
            <span className="mt-2.5 inline-block border border-card-accent px-3 py-1.5 text-[11px] font-semibold text-card-heading">Send a quote</span>
          </Link>
        );
        return (
          <ClearableRequest key={r.id} id={r.id} title={r.title} toMe={r.toMe}>
            {card}
          </ClearableRequest>
        );
      })}
    </ul>
  );
}

// `off`: suspended, so they're greyed out with nothing to tap
export function QuoteList({ quotes, empty = "You haven't sent any quotes yet.", off = false }: { quotes: MyQuote[]; empty?: string; off?: boolean }) {
  if (!quotes.length) return <Empty text={empty} />;
  return (
    <ul className="mt-3 space-y-2">
      {quotes.map((q) => {
        const text = (
          <span className="min-w-0">
            <b className="block truncate text-[12px]">{q.requestTitle}</b>
            <small className="block text-[11px] text-card-muted">
              {q.totalLabel} · {q.status === "pending" ? `${timeLeft(q.expiresAt, 0)} left` : QUOTE_STATUS[q.status]}
            </small>
          </span>
        );
        // accepted: the quote's details (the chat is under Deals);
        // declined or withdrawn: nothing left to open, so just the line
        const href = !off && (q.status === "pending" || q.status === "expired" || q.status === "accepted") ? `/shopper/requests/${q.requestId}` : null;
        return (
          <li key={q.id}>
            {href ? (
              <Link href={href} className="flex items-center justify-between gap-3 bg-card p-3.5 text-card-text">
                {text}
                <span className="flex-none border border-card-accent px-3 py-1.5 text-[11px] font-semibold text-card-heading">
                  {q.status === "pending" ? "Open" : q.status === "expired" ? "Renew" : "View details"}
                </span>
              </Link>
            ) : (
              <div className={`bg-card p-3.5 text-card-text ${off ? "opacity-50" : "opacity-70"}`}>{text}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// `receipts`: finished deals that still need one, said on each
export function DealList({ deals, receipts }: { deals: Deal[]; receipts?: Map<string, string> }) {
  if (!deals.length) return <Empty text="No open deals." />;
  return (
    <ul className="mt-3 space-y-2">
      {deals.map((c) => (
        <li key={c.id}>
          <Link href={`/shopper/chats/${c.id}`} className={`flex items-center gap-3 bg-dock p-3 text-white ${c.status !== "active" && !receipts ? "opacity-70" : ""}`}>
            <span className="grid size-[38px] flex-none place-items-center overflow-hidden rounded-full bg-white text-[10px] font-bold text-cobalt">
              {c.other.photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.other.photo} alt="" className="size-full object-cover" />
              ) : (
                initials(c.other.name)
              )}
            </span>
            <span className="min-w-0 flex-1">
              <b className="block truncate text-[11px]">{c.title}</b>
              <small className={`block truncate text-[11px] ${c.hold || receipts ? "font-semibold text-white" : "text-white/60"}`}>
                {receipts ? receipts.get(c.id) : c.status !== "active" ? `${DEAL_END[c.status]} · with ${c.other.name}` : (c.hold ?? c.last?.body ?? `with ${c.other.name}`)}
              </small>
            </span>
            {receipts ? (
              <span className="flex-none bg-white px-2.5 py-1 text-[10px] font-semibold text-cobalt">Send receipt</span>
            ) : c.status !== "active" ? (
              // ended: read-only chat, said plainly
              <span className="flex-none border border-white/40 px-2.5 py-1 text-[10px] font-semibold text-white">View chat</span>
            ) : (
              <span className="flex-none text-[10px] text-white/50"><LocalTime iso={c.at} /></span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}
