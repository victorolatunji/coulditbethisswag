import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { DEFAULT_CURRENCY } from "@/lib/catalog";
import { getItem } from "@/lib/items-server";
import { getMyProfile } from "@/lib/profile";
import { getShoppers } from "@/lib/requests";
import { RequestForm } from "./RequestForm";

export const metadata: Metadata = {
  title: "Request a piece",
  description: "Name the piece you want. Shoppers find it, check it's real and send you a quote.",
};

// the shoppers, and the item it was started from, come from the database
async function Form({ searchParams }: { searchParams: PageProps<"/request">["searchParams"] }) {
  const { item: id } = await searchParams;
  const [shoppers, item, me] = await Promise.all([getShoppers(), typeof id === "string" ? getItem(id).catch(() => null) : null, getMyProfile()]);
  return <RequestForm key={item?.id ?? "blank"} shoppers={shoppers} fromItem={item} myWorlds={me?.worlds ?? []} myCurrency={me?.currency ?? DEFAULT_CURRENCY} />;
}

export default function Page({ searchParams }: PageProps<"/request">) {
  return (
    <AppShell>
      <Suspense>
        <Form searchParams={searchParams} />
      </Suspense>
    </AppShell>
  );
}
