import type { Metadata } from "next";
import Link from "next/link";
import { Face } from "@/components/support/Conversation";
import { getSupportChat } from "@/lib/admin";
import { GENERAL } from "@/lib/support";
import { AdminPage, Title } from "../../shared";
import { TeamReply } from "./TeamReply";

export const metadata: Metadata = { title: "Message" };

// One person's chat with our team, and the box to answer in.
export default function Page({ params }: PageProps<"/admin/messages/[id]">) {
  return (
    <AdminPage>
      <Chat params={params} />
    </AdminPage>
  );
}

async function Chat({ params }: { params: PageProps<"/admin/messages/[id]">["params"] }) {
  const { id } = await params;
  const c = await getSupportChat(id);
  if (!c) return <p className="pt-6 text-[12px] text-heading">Chat not found.</p>;
  return (
    <>
      <Link href={`/admin/messages?tab=${c.side}`} className="text-[11px] font-medium text-text underline underline-offset-2">
        ‹ Messages
      </Link>
      <div className="mt-3 flex items-center gap-2.5">
        <Face name={c.name} photo={c.photo} className="size-9 text-[11px]" />
        <div className="min-w-0">
          <Title>{c.name}</Title>
          <p className="pt-0.5 text-[11px] text-text">{c.side === "client" ? "Client" : "Shopper"}</p>
        </div>
      </div>
      {c.deals.length > 0 && (
        <ul className="mt-3 divide-y divide-card-muted/15 bg-card text-card-text">
          {c.deals.slice(0, 5).map((d) => (
            <li key={d.id}>
              <Link href={`/admin/deals/${d.id}`} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[11px]">
                <span className="min-w-0 truncate font-semibold">{d.title}</span>
                <span className="flex-none text-[11px] text-card-muted">
                  {d.flag ?? (d.status === "active" ? d.stage : d.status === "completed" ? "Finished" : "Cancelled")} <span aria-hidden="true">›</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <TeamReply
        chatId={c.id}
        userId={c.userId}
        name={c.name}
        photo={c.photo}
        waiting={c.waiting}
        readId={c.readId}
        messages={c.messages}
        labels={{
          [GENERAL]: { title: "General", stage: "" },
          ...Object.fromEntries(
            c.deals.map((d) => [d.id, { title: d.title, stage: d.status === "active" ? d.stage : d.status === "completed" ? "Finished" : "Cancelled" }]),
          ),
        }}
      />
    </>
  );
}
