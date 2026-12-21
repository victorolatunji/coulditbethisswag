import type { Metadata } from "next";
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
