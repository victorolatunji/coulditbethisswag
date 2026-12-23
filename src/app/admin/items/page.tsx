import type { Metadata } from "next";
import Link from "next/link";
import { ItemPhoto } from "@/components/ui/ItemPhoto";
import { getAdminItems } from "@/lib/admin";
import type { ItemState } from "@/lib/items";
import { WORLDS } from "@/lib/catalog";
import { AdminPage, Badge, Empty, More, Title } from "../shared";

export const metadata: Metadata = { title: "Items" };

const TABS: { id: ItemState; label: string; empty: string }[] = [
  { id: "draft", label: "Drafts", empty: "No drafts." },
  { id: "published", label: "Published", empty: "Nothing published yet." },
  { id: "hidden", label: "Hidden", empty: "Nothing hidden." },
];

export default function Page({ searchParams }: PageProps<"/admin/items">) {
  return (
    <AdminPage>
      <Items searchParams={searchParams} />
    </AdminPage>
  );
}

async function Items({ searchParams }: { searchParams: PageProps<"/admin/items">["searchParams"] }) {
  const sp = await searchParams;
  const tab = TABS.find((t) => t.id === sp.tab) ?? TABS[0];
  const { items, failed } = await getAdminItems();
  const list = items.filter((i) => i.state === tab.id);

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <Title>Items</Title>
        <div className="flex flex-none gap-2">
          <Link href="/admin/heat" className="inline-flex h-8 items-center border border-line px-3 text-[12px] font-semibold text-heading">
            Heat Chart
          </Link>
          <Link href="/admin/items/import" className="inline-flex h-8 items-center border border-line px-3 text-[12px] font-semibold text-heading">
            Add a pack
          </Link>
          <Link href="/admin/items/new" className="inline-flex h-8 items-center bg-accent px-3 text-[12px] font-semibold text-accent-text">
            Add item
          </Link>
        </div>
      </div>
      <nav className="mt-4 grid grid-cols-3 border border-line">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={`/admin/items?tab=${t.id}`}
            aria-current={t.id === tab.id ? "page" : undefined}
            className={`flex h-8 items-center justify-center text-[12px] font-semibold ${t.id === tab.id ? "bg-accent text-accent-text" : "text-heading"}`}
          >
            {t.label} ({items.filter((i) => i.state === t.id).length})
          </Link>
        ))}
      </nav>

      {failed ? (
        <Empty text="Couldn't load the items. Try again." />
      ) : list.length ? (
        <More
          items={list}
          shown={20}
          render={(rows) => (
            <ul className="mt-3 space-y-2">
              {rows.map((i) => (
                <li key={i.id}>
                  <Link href={`/admin/items/${i.id}`} className="flex items-center gap-3 bg-card p-2.5 text-card-text">
                    <span className="grid size-12 flex-none place-items-center overflow-hidden bg-plate text-center text-[10px] text-surface-muted">
                      {i.photos[0] ? (
                        <ItemPhoto src={i.photos[0]} px={48} className="size-12 p-1" />
                      ) : (
                        "No photo"
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-[13px]">{i.name}</b>
                      <small className="block truncate pt-0.5 text-[11px] text-card-muted">
                        {i.brand} · {WORLDS.find((w) => w.id === i.world)?.label ?? i.world}
                      </small>
                    </span>
                    {i.onHome && <Badge>Home</Badge>}
                    {i.onHeat && <Badge>Heat</Badge>}
                    <span className="font-bold text-card-heading" aria-hidden="true">›</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        />
      ) : (
        <Empty text={tab.empty} />
      )}
    </>
  );
}
