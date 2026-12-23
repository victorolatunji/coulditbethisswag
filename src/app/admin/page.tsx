import type { Metadata } from "next";
import { AllowAlerts } from "@/components/ui/AllowAlerts";
import Link from "next/link";
import { getAdminCounts, getReports, getReviews } from "@/lib/admin";
import { AdminPage, Section, Title } from "./shared";
import { DealRows } from "./deals/DealRows";
import { ReportRows } from "./reports/ReportRows";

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
  const [n, reports, reviews] = await Promise.all([getAdminCounts(), getReports(), getReviews()]);
  const tiles = [
    { href: "/admin/reports", n: n.reports, label: "Open reports" },
    { href: "/admin/reports?tab=flags", n: n.flags, label: "Chat flags" },
    { href: "/admin/reviews", n: n.reviews, label: "Reviews" },
    { href: "/admin/deals", n: n.deals, label: "Open deals" },
    { href: "/admin/accounts?tab=vet", n: n.toVet, label: "To vet" },
    { href: "/admin/items", n: n.drafts, label: "Items: drafts" },
  ];
  const open = reports.filter((r) => r.status === "open");
  return (
    <>
      <Title>Admin</Title>
      <AllowAlerts side="admin" className="mt-3" />
      <ul className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-6">
        {tiles.map((t) => (
          <li key={t.href}>
            <Link href={t.href} className="block bg-card p-3 text-card-text">
              <b className={`block text-[17px] leading-none ${t.n && t.href !== "/admin/deals" ? "text-card-down" : "text-card-heading"}`}>{t.n}</b>
              <small className="block pt-1 text-[10px] text-card-muted">{t.label}</small>
            </Link>
          </li>
        ))}
      </ul>
      {reviews.length > 0 && (
        <>
          <Section>Reviews waiting</Section>
          <DealRows deals={reviews.slice(0, 3)} href={() => "/admin/reviews"} />
        </>
      )}
      {open.length > 0 && (
        <>
          <Section>Open reports</Section>
          <ReportRows reports={open.slice(0, 3)} />
        </>
      )}
    </>
  );
}
