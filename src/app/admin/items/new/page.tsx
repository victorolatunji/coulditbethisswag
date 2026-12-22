import type { Metadata } from "next";
import Link from "next/link";
import { AdminPage, Title } from "../../shared";
import { ItemForm } from "../ItemForm";

export const metadata: Metadata = { title: "Add item" };

export default function Page() {
  return (
    <AdminPage>
      <Link href="/admin/items" className="text-[11px] font-medium text-text underline underline-offset-2">
        ‹ Items
      </Link>
      <div className="mt-3">
        <Title>Add item</Title>
      </div>
      <ItemForm />
    </AdminPage>
  );
}
