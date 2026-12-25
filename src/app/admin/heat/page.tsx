import type { Metadata } from "next";
import Link from "next/link";
import { ItemPhoto } from "@/components/ui/ItemPhoto";
import { getAdminHeat } from "@/lib/heat";
import { AdminPage, Empty, More, Title } from "../shared";
import { HeatControl } from "./HeatControl";

export const metadata: Metadata = { title: "Heat Chart" };

export default function Page() {
  return (
    <AdminPage>
      <Heat />
    </AdminPage>
  );
}

const count = (n: number, one: string, many: string) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;

async function Heat() {
  const { rows, failed } = await getAdminHeat();
  return (
    <>
      <Link href="/admin/items" className="text-[11px] font-medium text-text underline underline-offset-2">
        ‹ Items
      </Link>
      <div className="mt-3">
        <Title>Heat Chart</Title>
      </div>
      <p className="pt-0.5 text-[11px] text-text">New ranks every Monday. Counts are the last 7 days. Tap an item for its weeks.</p>
      {failed ? (
        <Empty text="Couldn't load the chart. Try again." />
      ) : rows.length ? (
        <More
          items={rows}
          shown={30}
          render={(list) => (
            <ul className="mt-3 space-y-2">
              {list.map(({ item, rank, setting, requests, saves, views }) => (
                <li key={item.id} className="flex items-center gap-2.5 bg-card p-2.5 text-card-text">
                  <span className="w-5 flex-none text-center font-display text-[13px] text-card-heading">{rank ?? "–"}</span>
                  <ItemPhoto src={item.photos[0]} px={48} className="size-10 flex-none" />
                  <Link href={`/admin/heat/${item.id}`} className="min-w-0 flex-1">
                    <b className="block truncate text-[11px]">{item.name}</b>
                    <small className="block pt-0.5 text-[10px] leading-tight text-card-muted">
                      {count(views, "view", "views")} · {count(saves, "save", "saves")} · {count(requests, "request", "requests")}
                    </small>
                  </Link>
                  <HeatControl key={setting} itemId={item.id} name={item.name} setting={setting} />
                </li>
              ))}
            </ul>
          )}
        />
      ) : (
        <Empty text="Nothing published yet." />
      )}
    </>
  );
}
