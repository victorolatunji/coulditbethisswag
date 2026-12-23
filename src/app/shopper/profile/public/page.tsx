import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { ShopperProfileView } from "@/components/profile/ShopperProfileView";
import { shopperGate } from "../../shared";

export const metadata: Metadata = { title: "My public profile" };

// The shopper's own public page, seen from the shopper side.
export default function Page() {
  return (
    <Suspense
      fallback={
        <AppShell shopper>
          <div className="mx-4 mt-6 h-[60dvh] bg-white/5" />
        </AppShell>
      }
    >
      <Preview />
    </Suspense>
  );
}

async function Preview() {
  const { me, notice } = await shopperGate("/shopper/profile/public");
  if (!me) return <AppShell shopper>{notice}</AppShell>;
  return <ShopperProfileView handle={me.handle} preview />;
}
