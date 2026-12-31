import type { Metadata } from "next";
import { Suspense } from "react";
import { ChatLoading } from "@/app/chats/[id]/ChatLoading";
import { CaseRoom } from "@/components/cases/CaseRoom";
import { AppShell } from "@/components/ui/AppShell";
import { getCase } from "@/lib/cases-server";
import { Notice, shopperGate } from "../../shared";

export const metadata: Metadata = { title: "Your case" };

// The shopper's side of a case, also while suspended.
export default function Page({ params }: PageProps<"/shopper/cases/[id]">) {
  return (
    <Suspense fallback={<ChatLoading side="shopper" to="/shopper/profile" />}>
      <One params={params} />
    </Suspense>
  );
}

async function One({ params }: { params: PageProps<"/shopper/cases/[id]">["params"] }) {
  const { id } = await params;
  const { me, notice } = await shopperGate(`/shopper/cases/${id}`, true);
  const c = me ? await getCase(id, "shopper") : null;
  if (!c) {
    return (
      <AppShell shopper>
        <div className="px-4 pt-3 md:pt-8">{notice ?? <Notice text="This case isn't available." href="/shopper/profile" link="Back to Profile" />}</div>
      </AppShell>
    );
  }
  return (
    <AppShell fill shopper>
      <CaseRoom key={c.id} c={c} />
    </AppShell>
  );
}
