import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { LocalTime } from "@/components/ui/LocalTime";
import { DEFAULT_CURRENCY } from "@/lib/catalog";
import { getItem } from "@/lib/items-server";
import { getMyProfile } from "@/lib/profile";
import { getLastAnswers, getRequestToEdit, getShoppers } from "@/lib/requests";
import { getMyStrikes } from "@/lib/strikes";
import { RequestForm } from "./RequestForm";

export const metadata: Metadata = {
  title: "Request a piece",
  description: "Name the piece you want and personal shoppers send you quotes. Asking is free, from anywhere in the world.",
};

// the shoppers, and the item it was started from, come from the database
async function Form({ searchParams }: { searchParams: PageProps<"/request">["searchParams"] }) {
  const { item: id, edit: editId } = await searchParams;
  const [shoppers, item, me, limits, last] = await Promise.all([
    getShoppers(),
    typeof id === "string" ? getItem(id).catch(() => null) : null,
    getMyProfile(),
    getMyStrikes("client"),
    getLastAnswers(),
  ]);
  // changing one that waits for our team is fine during a pause
  const edit = typeof editId === "string" ? await getRequestToEdit(editId) : null;
  if (typeof editId === "string" && !edit) return <Note text="This request can't be changed any more." href="/orders" link="Go to Orders" />;
  if (!edit && (limits?.suspended || limits?.pausedUntil)) {
    return (
      <Note
        text={
          limits.suspended ? (
            "Your account is suspended."
          ) : (
            <>
              New requests are paused until <LocalTime iso={limits.pausedUntil!} look="day" />.
            </>
          )
        }
        href="/me"
        link="See why"
      />
    );
  }
  return (
    <RequestForm key={edit?.id ?? item?.id ?? "blank"} shoppers={shoppers} fromItem={item} myWorlds={me?.worlds ?? []} myCurrency={me?.currency ?? DEFAULT_CURRENCY} edit={edit} last={last} />
  );
}

function Note({ text, href, link }: { text: React.ReactNode; href: string; link: string }) {
  return (
    <div className="px-4 pt-7">
      <p className="text-[12px] text-heading">{text}</p>
      <Link href={href} className="mt-4 inline-flex h-9 items-center bg-accent px-4 text-[11px] font-semibold text-accent-text">
        {link}
      </Link>
    </div>
  );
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
