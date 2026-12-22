import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { getVettedShoppers } from "@/lib/requests";
import { RequestForm } from "./RequestForm";

export const metadata: Metadata = {
  title: "Request a piece",
  description: "Name the piece you want. Shoppers find it, check it's real and send you a quote.",
};

// the vetted shoppers come from the database, so the form waits for them
async function Form() {
  const shoppers = await getVettedShoppers();
  return <RequestForm shoppers={shoppers} />;
}

export default function Page() {
  return (
    <AppShell>
      <Suspense>
        <Form />
      </Suspense>
    </AppShell>
  );
}
