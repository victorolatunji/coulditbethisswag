import type { Metadata } from "next";
import Link from "next/link";
import { getAdminDeals } from "@/lib/admin";
import { AdminPage, More, Section, Title } from "../shared";
import { DealRows } from "./DealRows";

export const metadata: Metadata = { title: "Deals" };

export default function Page() {
  return (
    <AdminPage>
      <Deals />
    </AdminPage>
  );
}

async function Deals() {
  const { open, ended } = await getAdminDeals();
  return (
    <>
      <Title>Deals</Title>
      <Link href="/admin/deals/shipping" className="mt-3 flex h-9 items-center justify-between border border-line px-3 text-[11px] font-semibold text-heading">
        Shipping prices <span aria-hidden="true">›</span>
      </Link>
      <More items={open} shown={20} render={(list) => <DealRows deals={list} empty="No open deals." />} />
      {ended.length > 0 && (
        <>
          <Section>Past deals ({ended.length})</Section>
          <More items={ended} render={(list) => <DealRows deals={list} />} />
        </>
      )}
    </>
  );
}
