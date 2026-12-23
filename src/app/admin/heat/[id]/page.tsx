import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ItemPhoto } from "@/components/ui/ItemPhoto";
import { getItemWeeks } from "@/lib/heat";
import { AdminPage, Empty, Title } from "../../shared";

export const metadata: Metadata = { title: "Item views" };

export default function Page({ params }: PageProps<"/admin/heat/[id]">) {
  return (
    <AdminPage>
      <Views params={params} />
    </AdminPage>
  );
}

const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// One item's views, week by week: real numbers to show a brand
async function Views({ params }: { params: PageProps<"/admin/heat/[id]">["params"] }) {
  const { item, weeks, failed } = await getItemWeeks((await params).id);
  if (!item && !failed) notFound();
  const total = weeks.reduce((sum, w) => sum + w.views, 0);
  const most = Math.max(1, ...weeks.map((w) => w.views));
  return (
    <>
      <Link href="/admin/heat" className="text-[11px] font-medium text-text underline underline-offset-2">
        ‹ Heat Chart
      </Link>
      {!item || failed ? (
        <Empty text="Couldn't load the views. Try again." />
      ) : (
        <>
          <div className="mt-3 flex items-center gap-3">
            <ItemPhoto src={item.photos[0]} px={64} className="size-14 flex-none" />
            <div className="min-w-0">
              <Title>{item.name}</Title>
              <p className="text-[11px] text-text">
                {item.brand} · {total.toLocaleString("en-GB")} {total === 1 ? "view" : "views"} in {weeks.length} {weeks.length === 1 ? "week" : "weeks"}
              </p>
            </div>
          </div>
          {weeks.length ? (
            <ul className="mt-4 bg-card text-card-text">
              {weeks.map((w) => (
                <li key={w.week} className="border-b border-card-muted/20 px-3 py-2.5 last:border-b-0">
                  <div className="flex items-baseline justify-between gap-3 text-[12px]">
                    <span>Week of {day(w.week)}</span>
                    <b className="text-card-heading">
                      {w.views.toLocaleString("en-GB")} {w.views === 1 ? "view" : "views"}
                    </b>
                  </div>
                  <span aria-hidden="true" className="mt-1.5 block h-1 bg-cobalt" style={{ width: `${(w.views / most) * 100}%` }} />
                  {w.rank && <small className="block pt-1 text-[10px] text-card-muted">Number {w.rank} on the chart after it</small>}
                </li>
              ))}
            </ul>
          ) : (
            <Empty text="No views yet." />
          )}
          <p className="pt-3 text-[11px] text-text">One view per person a day. Admins and bots aren&apos;t counted.</p>
        </>
      )}
    </>
  );
}
