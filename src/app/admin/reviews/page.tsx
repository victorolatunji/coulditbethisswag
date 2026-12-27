import type { Metadata } from "next";
import Link from "next/link";
import { PhotoViewer } from "@/components/ui/PhotoViewer";
import { getReviews } from "@/lib/admin";
import { getRequestsToCheck, getReworded, getStopped, getSuspended, type RequestToCheck, type Wording } from "@/lib/admin-checks";
import { GiveStrike } from "../reports/GiveStrike";
import { AdminPage, Badge, day, Empty, More, Section, Title } from "../shared";
import { RequestDecision } from "./RequestDecision";
import { ReviewDecision } from "./ReviewDecision";

export const metadata: Metadata = { title: "Reviews" };

const TABS = [
  { id: "requests", label: "Requests" },
  { id: "cancels", label: "Cancels" },
] as const;

// Requests: what to check before shoppers see it, or that a shopper flagged.
// Cancels: a shopper declined a client's cancel request, and the client asked us to look.
export default function Page({ searchParams }: PageProps<"/admin/reviews">) {
  return (
    <AdminPage>
      <Reviews searchParams={searchParams} />
    </AdminPage>
  );
}

async function Reviews({ searchParams }: { searchParams: PageProps<"/admin/reviews">["searchParams"] }) {
  const sp = await searchParams;
  const tab = TABS.find((t) => t.id === sp.tab) ?? TABS[0];
  const [requests, reviews] = await Promise.all([getRequestsToCheck(), getReviews()]);
  const counts = { requests: requests.length, cancels: reviews.length };
  return (
    <>
      <Title>Reviews</Title>
      <nav className="mt-4 grid grid-cols-2 border border-line">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={t.id === "requests" ? "/admin/reviews" : `/admin/reviews?tab=${t.id}`}
            aria-current={t.id === tab.id ? "page" : undefined}
            className={`flex h-8 items-center justify-center text-[11px] font-semibold ${t.id === tab.id ? "bg-accent text-accent-text" : "text-heading"}`}
          >
            {t.label} ({counts[t.id]})
          </Link>
        ))}
      </nav>
      {tab.id === "requests" ? <Requests requests={requests} /> : <Cancels reviews={reviews} />}
    </>
  );
}

async function Requests({ requests }: { requests: RequestToCheck[] }) {
  const [stopped, reworded, suspended] = await Promise.all([getStopped(), getReworded(), getSuspended()]);
  return (
    <>
      {!requests.length && <Empty text="Nothing to check." />}
      <ul className="mt-3 space-y-2">
        {requests.map((r) => (
          <li key={r.id} className="bg-card p-3.5 text-card-text">
            <div className="flex items-start justify-between gap-3">
              <b className="min-w-0 text-[12px] leading-tight [overflow-wrap:anywhere]">{r.title}</b>
              <Badge strong={r.live}>{r.live ? "Flagged" : r.asked ? "Asked us" : r.words.length ? "Not sure" : "Reworded"}</Badge>
            </div>
            <p className="pt-1 text-[11px] text-card-muted">
              {r.client}
              {r.details ? ` · ${r.details}` : ""} · {day(r.at)}
            </p>
            {r.notes && <p className="mt-2 whitespace-pre-line border-l-2 border-card-accent pl-2.5 text-[11px] [overflow-wrap:anywhere]">{r.notes}</p>}
            {r.link && /^https?:\/\//i.test(r.link) && (
              <a href={r.link} target="_blank" rel="noopener noreferrer nofollow" className="mt-2 block truncate text-[11px] text-card-heading underline underline-offset-2">
                {r.link}
              </a>
            )}
            {r.photos.length > 0 && <PhotoViewer photos={r.photos} alt="Request photo" className="mt-2 grid grid-cols-5 gap-1.5 md:grid-cols-8" />}
            {!r.live && r.words.length > 0 && (
              <p className="mt-2 text-[11px]">
                Because of: <b>{r.words.join(", ")}</b>
              </p>
            )}
            <Before list={r.before} />
            {r.flags.map((f, i) => (
              <p key={i} className="mt-2 border-l-2 border-card-down pl-2.5 text-[11px] [overflow-wrap:anywhere]">
                {f.who} says it isn&apos;t allowed{f.note ? <>: &ldquo;{f.note}&rdquo;</> : "."}
              </p>
            ))}
            {r.stoppedBefore > 0 && (
              <p className="mt-2 text-[11px] text-card-muted">
                {r.stoppedBefore} stopped request{r.stoppedBefore > 1 ? "s" : ""} in 30 days
              </p>
            )}
            {r.dealId && (
              <Link href={`/admin/deals/${r.dealId}`} className="mt-2 inline-block text-[11px] font-semibold text-card-heading underline underline-offset-2">
                A quote was accepted. See the deal
              </Link>
            )}
            <RequestDecision id={r.id} seen={r.seen} live={r.live} hasDeal={!!r.dealId} />
            <div className="mt-2">
              {!suspended("client", r.clientId) && <GiveStrike userId={r.clientId} side="client" who={r.client} />}
            </div>
          </li>
        ))}
      </ul>
      {reworded.length > 0 && (
        <>
          <Section>Reworded, shoppers see it now</Section>
          <More items={reworded} render={(list) => (
            <ul className="mt-3 space-y-2">
              {list.map((r) => (
                <li key={r.id} className="bg-card p-3.5 text-card-text">
                  <b className="block text-[12px] leading-tight [overflow-wrap:anywhere]">{r.title}</b>
                  <p className="pt-1 text-[11px] text-card-muted [overflow-wrap:anywhere]">
                    {r.client}
                    {r.brand ? ` · ${r.brand}` : ""} · {day(r.at)}
                  </p>
                  {r.notes && <p className="mt-2 whitespace-pre-line border-l-2 border-card-accent pl-2.5 text-[11px] [overflow-wrap:anywhere]">{r.notes}</p>}
                  <Before list={r.before} />
                  <RequestDecision id={r.id} seen="" live hasDeal={false} />
                  <div className="mt-2">
                    {!suspended("client", r.clientId) && <GiveStrike userId={r.clientId} side="client" who={r.client} />}
                  </div>
                </li>
              ))}
            </ul>
          )} />
        </>
      )}
      {stopped.length > 0 && (
        <>
          <Section>Stopped in 30 days</Section>
          <More items={stopped} render={(list) => (
            <ul className="mt-3 space-y-2">
              {list.map((s) => (
                <li key={s.clientId} className="bg-card p-3.5 text-card-text">
                  <b className="block truncate text-[12px]">
                    {s.client} <span className="font-normal text-card-muted">· {s.n}</span>
                  </b>
                  <p className="pb-2 pt-0.5 text-[11px] text-card-muted [overflow-wrap:anywhere]">{s.titles.join(" · ")}</p>
                  {!suspended("client", s.clientId) && <GiveStrike userId={s.clientId} side="client" who={s.client} />}
                </li>
              ))}
            </ul>
          )} />
        </>
      )}
      <Link href="/admin/reviews/words" className="mt-5 flex h-9 items-center justify-between border border-line px-3 text-[11px] font-semibold text-heading">
        Word list <span aria-hidden="true">›</span>
      </Link>
    </>
  );
}

// what it said before the client changed it
function Before({ list }: { list: Wording[] }) {
  if (!list.length) return null;
  return (
    <div className="mt-2 text-[11px]">
      Before:
      <ul className="mt-0.5 space-y-0.5 border-l-2 border-card-muted/40 pl-2.5 text-card-muted">
        {list.map((w, i) => (
          <li key={i} className="[overflow-wrap:anywhere]">
            {[w.title, w.brand, w.notes, w.link].filter(Boolean).join(" · ")}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Cancels({ reviews }: { reviews: Awaited<ReturnType<typeof getReviews>> }) {
  return (
    <>
      {!reviews.length && <Empty text="Nothing to review." />}
      <ul className="mt-3 space-y-2">
        {reviews.map((r) => (
          <li key={r.id} className="bg-card p-3.5 text-card-text">
            <div className="flex items-start justify-between gap-3">
              <b className="min-w-0 truncate text-[12px]">{r.title}</b>
              <Badge>{r.stage}</Badge>
            </div>
            <p className="truncate pt-1 text-[11px] text-card-muted">
              {r.client} → {r.shopper}
              {r.total ? ` · ${r.total}` : ""} · asked {day(r.askedAt)}
            </p>
            {r.history.length > 0 && (
              <ul className="mt-2 space-y-1 border-l-2 border-card-accent pl-2.5">
                {r.history.map((h, i) => (
                  <li key={i} className="text-[11px]">
                    {h}
                  </li>
                ))}
              </ul>
            )}
            <Link href={`/admin/deals/${r.id}`} className="mt-2 inline-block text-[11px] font-semibold text-card-heading underline underline-offset-2">
              Read the chat
            </Link>
            <ReviewDecision dealId={r.id} />
          </li>
        ))}
      </ul>
    </>
  );
}
