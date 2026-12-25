import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { getMyShopper } from "@/lib/requests";
import { shopperGate } from "../../shared";
import { ShopperEditForm } from "./ShopperEditForm";

export const metadata: Metadata = { title: "Edit shopper profile" };

export default function Page() {
  return (
    <AppShell shopper>
      <div className="px-4 pt-3 md:mx-auto md:max-w-[560px] md:pt-8">
        <Link href="/shopper/profile" className="text-[11px] font-medium text-text underline underline-offset-2">
          ‹ Back to profile
        </Link>
        <h1 className="mt-3 font-display text-[14px] text-heading">Edit profile</h1>
        <Suspense fallback={<div className="mt-4 h-[400px] bg-card/10" />}>
          <Form />
        </Suspense>
      </div>
    </AppShell>
  );
}

async function Form() {
  const { me, notice } = await shopperGate("/shopper/profile/edit");
  if (!me) return notice;
  const s = (await getMyShopper())!;
  return (
    <ShopperEditForm
      key={s.id} // someone else signs in on this phone: a fresh form
      userId={s.id}
      handle={s.handle}
      name={s.name}
      city={s.city}
      photo={s.photo}
      bio={s.bio}
      worlds={s.worlds}
      vetted={s.vetted}
      replyTime={s.replyTime}
      since={s.since}
      portfolio={s.portfolio}
    />
  );
}
