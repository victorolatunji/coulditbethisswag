import type { Metadata } from "next";
import Link from "next/link";
import { getSupportChats } from "@/lib/admin";
import { AdminPage, More, Section, Title } from "../shared";
import { ChatRows } from "./ChatRows";

export const metadata: Metadata = { title: "Messages" };

const TABS = [
  { id: "shopper", label: "Shoppers" },
  { id: "client", label: "Clients" },
] as const;

// What clients and shoppers wrote to our team, the ones without an answer first.
export default function Page({ searchParams }: PageProps<"/admin/messages">) {
  return (
    <AdminPage>
      <Chats searchParams={searchParams} />
    </AdminPage>
  );
}

async function Chats({ searchParams }: { searchParams: PageProps<"/admin/messages">["searchParams"] }) {
  const [sp, chats] = await Promise.all([searchParams, getSupportChats()]);
  const waiting = (side: string) => chats.filter((c) => c.side === side && c.waiting);
  // no tab asked for: the one with someone waiting
  const tab = TABS.find((t) => t.id === sp.tab) ?? TABS.find((t) => waiting(t.id).length) ?? TABS[0];
  const open = waiting(tab.id);
  const rest = chats.filter((c) => c.side === tab.id && !c.waiting);
  return (
    <>
      <Title>Messages</Title>
      <nav className="mt-4 grid grid-cols-2 border border-line">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={`/admin/messages?tab=${t.id}`}
            aria-current={t.id === tab.id ? "page" : undefined}
            className={`flex h-8 items-center justify-center text-[12px] font-semibold ${t.id === tab.id ? "bg-accent text-accent-text" : "text-heading"}`}
          >
            {t.label} ({waiting(t.id).length})
          </Link>
        ))}
      </nav>
      <ChatRows chats={open} side={false} empty="Nobody is waiting." />
      {rest.length > 0 && (
        <>
          <Section>Answered</Section>
          <More items={rest} shown={10} render={(list) => <ChatRows chats={list} side={false} />} />
        </>
      )}
    </>
  );
}
