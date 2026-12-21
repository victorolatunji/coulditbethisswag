import type { Metadata } from "next";
import Link from "next/link";
import { getReviews } from "@/lib/admin";
import { AdminPage, Badge, day, Empty, Title } from "../shared";
import { ReviewDecision } from "./ReviewDecision";

export const metadata: Metadata = { title: "Reviews" };

// A shopper declined a client's cancel request, and the client asked us to look.
export default function Page() {
  return (
    <AdminPage>
      <Reviews />
    </AdminPage>
  );
}

async function Reviews() {
  const reviews = await getReviews();
  return (
    <>
      <Title>Reviews</Title>
      {!reviews.length && <Empty text="Nothing to review." />}
      <ul className="mt-3 space-y-2">
        {reviews.map((r) => (
          <li key={r.id} className="bg-card p-3.5 text-card-text">
            <div className="flex items-start justify-between gap-3">
              <b className="min-w-0 truncate text-[14px]">{r.title}</b>
              <Badge>{r.stage}</Badge>
            </div>
            <p className="truncate pt-1 text-[11.5px] text-card-muted">
              {r.client} → {r.shopper}
              {r.total ? ` · ${r.total}` : ""} · asked {day(r.askedAt)}
            </p>
            {r.history.length > 0 && (
              <ul className="mt-2 space-y-1 border-l-2 border-card-accent pl-2.5">
                {r.history.map((h, i) => (
                  <li key={i} className="text-[12px]">
                    {h}
                  </li>
                ))}
              </ul>
            )}
            <Link href={`/admin/deals/${r.id}`} className="mt-2 inline-block text-[12px] font-semibold text-card-heading underline underline-offset-2">
              Read the chat
            </Link>
            <ReviewDecision dealId={r.id} />
          </li>
        ))}
      </ul>
    </>
  );
}
