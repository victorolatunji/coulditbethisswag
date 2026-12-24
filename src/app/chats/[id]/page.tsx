import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { getDealChat, getUserId } from "@/lib/deals";
import { ChatLoading } from "./ChatLoading";
import { ChatRoom } from "./ChatRoom";
import { GoTo } from "./GoTo";

export const metadata: Metadata = { title: "Deal chat" };

// One deal chat. Named after the deal, with the deal pinned on top.
// The client's side of a deal chat. The shopper's is /shopper/chats/[id]
// (an old link here moves them there), so the two sides never mix.
export default function Page({ params }: PageProps<"/chats/[id]">) {
  return (
    <Suspense fallback={<ChatLoading side="client" />}>
      <Chat params={params} />
    </Suspense>
  );
}

async function Chat({ params }: { params: PageProps<"/chats/[id]">["params"] }) {
  const { id } = await params;
  // (a plain message here, not a redirect or 404: those can't be sent once
  // the page has started streaming, and the browser would keep reloading)
  if (!(await getUserId())) {
    return (
      <AppShell fill>
        <Notice text="Sign in to see this chat." href={`/login?next=/chats/${id}`} link="Sign in" />
      </AppShell>
    );
  }
  const chat = await getDealChat(id);
  if (!chat) {
    return (
      <AppShell fill>
        <Notice text="This chat isn't available." href="/orders" link="Back to Orders" />
      </AppShell>
    );
  }
  if (chat.myRole === "shopper") {
    return (
      <AppShell shopper>
        <GoTo href={`/shopper/chats/${id}`} />
      </AppShell>
    );
  }
  return (
    <AppShell fill>
      <ChatRoom chat={chat} />
    </AppShell>
  );
}

function Notice({ text, href, link }: { text: string; href: string; link: string }) {
  return (
    <div className="px-4 pt-10 md:mx-auto md:max-w-[400px]">
      <p className="text-[13px] text-heading">{text}</p>
      <Link href={href} className="mt-4 inline-flex h-9 items-center bg-accent px-4 text-[12px] font-semibold text-accent-text">
        {link}
      </Link>
    </div>
  );
}
