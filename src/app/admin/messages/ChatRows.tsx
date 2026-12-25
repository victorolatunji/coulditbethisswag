import Link from "next/link";
import type { AdminChat } from "@/lib/admin";
import { LocalTime } from "@/components/ui/LocalTime";
import { Badge, Empty } from "../shared";

// Chats with our team, one line each. `side`: say who they are, where both show.
export function ChatRows({ chats, side = true, empty = "No messages." }: { chats: AdminChat[]; side?: boolean; empty?: string }) {
  if (!chats.length) return <Empty text={empty} />;
  return (
    <ul className="mt-3 space-y-2">
      {chats.map((c) => (
        <li key={c.id}>
          <Link href={`/admin/messages/${c.id}`} className="block bg-card p-3.5 text-card-text">
            <div className="flex items-start justify-between gap-3">
              <b className="min-w-0 truncate text-[12px]">
                {c.name}
                {side && <span className="font-normal text-card-muted"> · {c.side}</span>}
              </b>
              {c.waiting && <Badge strong>Waiting</Badge>}
            </div>
            <p className="truncate pt-1 text-[11px]">{c.last}</p>
            <p className="truncate pt-0.5 text-[11px] text-card-muted">
              <LocalTime iso={c.at} />
              {c.deal && ` · ${c.deal}`}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
