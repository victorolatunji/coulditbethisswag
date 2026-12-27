import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { getDealChat } from "@/lib/deals";
import { ChatLoading } from "@/app/chats/[id]/ChatLoading";
import { ChatRoom } from "@/app/chats/[id]/ChatRoom";
import { Notice, shopperGate } from "../../shared";

export const metadata: Metadata = { title: "Deal chat" };

// A deal chat on the shopper side: same chat, its own address, so it never
// leaves the shopper side (or the shopper home screen app).
export default function Page({ params }: PageProps<"/shopper/chats/[id]">) {
  return (
    <Suspense fallback={<ChatLoading side="shopper" />}>
      <Chat params={params} />
    </Suspense>
  );
}

async function Chat({ params }: { params: PageProps<"/shopper/chats/[id]">["params"] }) {
  const { id } = await params;
  const { me, notice } = await shopperGate(`/shopper/chats/${id}`, true);
  if (!me) {
    return (
      <AppShell shopper>
        <div className="px-4 pt-3 md:pt-8">{notice}</div>
      </AppShell>
    );
  }
  const chat = await getDealChat(id);
  if (!chat || chat.myRole !== "shopper") {
    return (
      <AppShell shopper>
        <div className="px-4 pt-3 md:pt-8">
          <Notice text="This chat isn't available." href="/shopper/deals" link="Back to deals" />
        </div>
      </AppShell>
    );
  }
  // suspended: deals on hold are greyed out, until our team decides
  if (chat.held && chat.stage < 3) redirect("/shopper/deals");
  return (
    <AppShell fill shopper>
      <ChatRoom chat={chat} />
    </AppShell>
  );
}
