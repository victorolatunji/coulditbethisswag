import type { Metadata } from "next";
import { SignOutButton } from "@/app/me/SignOutButton";
import { AddToHomeRow } from "@/components/ui/AddToHome";
import { AllowAlerts } from "@/components/ui/AllowAlerts";
import Link from "next/link";
import { getAdminCounts, getAdminDeals, getFailedEmails, getReports, getReviews, getSupportChats } from "@/lib/admin";
import { getRequestsToCheck } from "@/lib/admin-checks";
import { WAY_IN } from "./nav";
import { AdminPage, More, Section, Title } from "./shared";
import { DealRows } from "./deals/DealRows";
import { ReportRows } from "./reports/ReportRows";
import { ChatRows } from "./messages/ChatRows";
import { FailedEmails } from "./FailedEmails";

export const metadata: Metadata = { title: "Admin" };

// The admin's home: what needs doing now.
export default function Page() {
  return (
    <AdminPage>
      <Home />
    </AdminPage>
  );
}

async function Home() {
  const [n, reports, reviews, deals, emails, chats, requests] = await Promise.all([
    getAdminCounts(),
    getReports(),
    getReviews(),
    getAdminDeals(),
    getFailedEmails(),
    getSupportChats(),
    getRequestsToCheck(),
  ]);
  const waiting = chats.filter((c) => c.waiting);
  const stuck = deals.open.filter((d) => d.flag?.startsWith("No movement"));
  const tiles = [
    { href: "/admin/messages", n: n.messages, label: "Messages" },
    { href: "/admin/reports", n: n.reports, label: "Open reports" },
    { href: "/admin/reports?tab=flags", n: n.flags, label: "Chat flags" },
    { href: "/admin/reviews", n: n.requests, label: "Requests to check" },
    { href: "/admin/reviews?tab=cancels", n: n.reviews, label: "Cancel reviews" },
    { href: "/admin/reports?tab=strikes", n: n.appeals, label: "Strike appeals" },
    { href: "/admin/deals", n: n.deals, label: "Open deals" },
    { href: "/admin/accounts?tab=apply", n: n.applications, label: "Applications" },
    { href: "/admin/accounts?tab=vet", n: n.toVet, label: "To vet" },
    { href: "/admin/items", n: n.drafts, label: "Items: drafts" },
  ];
  const open = reports.filter((r) => r.status === "open");
  return (
    <>
      <Title>Admin</Title>
      <AllowAlerts side="own" className="mt-3" />
      <ul className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
        {tiles.map((t) => (
          <li key={t.href}>
            <Link href={t.href} className="block bg-card p-3 text-card-text">
              <b className={`block text-[14px] leading-none ${t.n && t.href !== "/admin/deals" ? "text-card-down" : "text-card-heading"}`}>{t.n}</b>
              <small className="block pt-1 text-[10px] text-card-muted">{t.label}</small>
            </Link>
          </li>
        ))}
      </ul>
      {waiting.length > 0 && (
        <>
          <Section>Messages waiting ({waiting.length})</Section>
          <ChatRows chats={waiting.slice(0, 3)} />
        </>
      )}
      {requests.length > 0 && (
        <>
          <Section>Requests to check ({requests.length})</Section>
          <ul className="mt-3 space-y-2">
            {requests.slice(0, 3).map((r) => (
              <li key={r.id}>
                <Link href="/admin/reviews" className="flex items-center justify-between gap-3 bg-card p-3.5 text-card-text">
                  <span className="min-w-0">
                    <b className="block truncate text-[12px]">{r.title}</b>
                    <small className="block truncate pt-0.5 text-[11px] text-card-muted">{r.live ? "Flagged by a shopper" : r.client}</small>
                  </span>
                  <span aria-hidden="true">›</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      {emails.length > 0 && (
        <>
          <Section>Emails that didn&apos;t send ({emails.length})</Section>
          <FailedEmails emails={emails} />
        </>
      )}
      {deals.money.length > 0 && (
        <>
          <Section>Money to look at ({deals.money.length})</Section>
          <More items={deals.money} render={(list) => <DealRows deals={list} />} />
        </>
      )}
      {deals.receipts.length > 0 && (
        <>
          <Section>Receipts to check ({deals.receipts.length})</Section>
          <More items={deals.receipts} render={(list) => <DealRows deals={list} />} />
        </>
      )}
      {stuck.length > 0 && (
        <>
          <Section>Deals not moving ({stuck.length})</Section>
          <DealRows deals={stuck.slice(0, 5)} />
        </>
      )}
      {reviews.length > 0 && (
        <>
          <Section>Reviews waiting</Section>
          <DealRows deals={reviews.slice(0, 3)} href={() => "/admin/reviews?tab=cancels"} />
        </>
      )}
      {open.length > 0 && (
        <>
          <Section>Open reports</Section>
          <ReportRows reports={open.slice(0, 3)} />
        </>
      )}
      <div className="mt-6 space-y-2 md:max-w-[220px]">
        <AddToHomeRow side="own" />
        <SignOutButton next={WAY_IN} />
      </div>
    </>
  );
}
