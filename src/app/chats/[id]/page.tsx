import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { CHATS } from "@/lib/chats";
import { SHOPPERS } from "@/lib/sample-data";
import { ChatRoom } from "./ChatRoom";

export function generateStaticParams() {
  return CHATS.map((c) => ({ id: c.id }));
}

export async function generateMetadata({ params }: PageProps<"/chats/[id]">): Promise<Metadata> {
  const { id } = await params;
  const chat = CHATS.find((c) => c.id === id);
  return { title: chat?.title ?? "Chat" };
}

// One deal chat. Named after the deal, with the deal pinned on top.
export default function Page({ params }: PageProps<"/chats/[id]">) {
  return (
    <AppShell fill>
      <Suspense fallback={<div className="mx-4 mt-4 h-[60dvh] bg-white/5" />}>
        <Chat params={params} />
      </Suspense>
    </AppShell>
  );
}

async function Chat({ params }: { params: PageProps<"/chats/[id]">["params"] }) {
  const { id } = await params;
  const chat = CHATS.find((c) => c.id === id);
  const shopper = chat && SHOPPERS.find((s) => s.handle === chat.shopper);
  if (!chat || !shopper) notFound();
  return <ChatRoom chat={chat} shopper={shopper} />;
}
