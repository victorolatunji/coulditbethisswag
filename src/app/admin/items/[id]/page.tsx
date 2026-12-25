import type { Metadata } from "next";
import Link from "next/link";
import { getAdminItem } from "@/lib/admin";
import { AdminPage, Title } from "../../shared";
import { ItemForm } from "../ItemForm";

export const metadata: Metadata = { title: "Edit item" };

export default function Page({ params }: PageProps<"/admin/items/[id]">) {
  return (
    <AdminPage>
      <Edit params={params} />
    </AdminPage>
  );
}

async function Edit({ params }: { params: PageProps<"/admin/items/[id]">["params"] }) {
  const { id } = await params;
  const item = await getAdminItem(id);
  return (
    <>
      <Link href={`/admin/items?tab=${item?.state ?? "draft"}`} className="text-[11px] font-medium text-text underline underline-offset-2">
        ‹ Items
      </Link>
      {item ? (
        <>
          <div className="mt-3">
            <Title>Edit item</Title>
          </div>
          <ItemForm key={item.id} item={item} />
        </>
      ) : (
        <p className="pt-6 text-[12px] text-heading">Item not found.</p>
      )}
    </>
  );
}
