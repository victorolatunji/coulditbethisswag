import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChatLoading } from "@/app/chats/[id]/ChatLoading";
import { CaseRoom } from "@/components/cases/CaseRoom";
import { AppShell } from "@/components/ui/AppShell";
import { getCase } from "@/lib/cases-server";
import { getUserId } from "@/lib/deals";

export const metadata: Metadata = { title: "Your case" };

// A client's case. The shopper's side of it is /shopper/cases/[id].
export default function Page({ params }: PageProps<"/cases/[id]">) {
  return (
    <Suspense fallback={<ChatLoading side="client" to="/me" />}>
      <One params={params} />
    </Suspense>
  );
}

async function One({ params }: { params: PageProps<"/cases/[id]">["params"] }) {
  const { id } = await params;
  const me = await getUserId();
  const c = me ? await getCase(id, "client") : null;
  if (!c) {
    return (
      <AppShell fill>
        <div className="px-4 pt-10 md:mx-auto md:max-w-[400px]">
          <p className="text-[12px] text-heading">{me ? "This case isn't available." : "Sign in to see this case."}</p>
          <Link href={me ? "/me" : `/login?next=/cases/${id}`} className="mt-4 inline-flex h-9 items-center bg-accent px-4 text-[11px] font-semibold text-accent-text">
            {me ? "Back to Profile" : "Sign in"}
          </Link>
        </div>
      </AppShell>
    );
  }
  return (
    <AppShell fill>
      <CaseRoom key={c.id} c={c} />
    </AppShell>
  );
}
