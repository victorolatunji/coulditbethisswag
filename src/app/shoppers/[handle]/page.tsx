import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { getPublicShopper } from "@/lib/requests";
import { ShopperProfileView } from "@/components/profile/ShopperProfileView";

export async function generateMetadata({
  params,
}: PageProps<"/shoppers/[handle]">): Promise<Metadata> {
  const { handle } = await params;
  const shopper = await getPublicShopper(handle);
  return shopper
    ? {
        title: `${shopper.name}, shopper in ${shopper.city}`,
        description: `Request a piece from ${shopper.name}, a personal shopper in ${shopper.city}.`,
      }
    : { title: "Shopper" };
}

// Public shopper profile: who they are, what they shop, what they've found.
export default function Page({ params }: PageProps<"/shoppers/[handle]">) {
  return (
    <Suspense
      fallback={
        <AppShell>
          <div className="mx-4 mt-6 h-[60dvh] bg-white/5" />
        </AppShell>
      }
    >
      <ShopperDetail params={params} />
    </Suspense>
  );
}

// Reads the URL, so it streams in behind Suspense (keeps navigation instant).
async function ShopperDetail({ params }: { params: PageProps<"/shoppers/[handle]">["params"] }) {
  const { handle } = await params;
  return <ShopperProfileView handle={handle} />;
}
