import type { Metadata } from "next";
import Link from "next/link";
import { AdminPage, Title } from "../../shared";
import { ImportItems } from "./ImportItems";

export const metadata: Metadata = { title: "Add a pack" };

export default function Page() {
  return (
    <AdminPage>
      <Link href="/admin/items" className="text-[11px] font-medium text-text underline underline-offset-2">
        ‹ Items
      </Link>
      <div className="mt-3">
        <Title>Add a pack</Title>
      </div>
      <ImportItems />
    </AdminPage>
  );
}
