"use client";

import { useState, type RefObject } from "react";
import { LocalTime } from "@/components/ui/LocalTime";
import type { SupportMessage, SupportSide, Topic, TopicLabel } from "@/lib/support";
import { Messages } from "./Conversation";

// A chat with our team, one section for each thing it's about: a deal, or
// General. The newest is last. One is open, the others show only their
// heading, the date of their last message and how many are new.

export const labelText = (l: TopicLabel | undefined) => (l ? [l.title, l.stage].filter(Boolean).join(" · ") : "Another deal");

// How many are new in each closed section. `readId`: the last message seen
// when this opened. `theirs`: true for the other end's messages.
export function useUnread(topics: Topic[], open: string[], readId: number, theirs: (m: SupportMessage) => boolean) {
  const [seen, setSeen] = useState<Record<string, number>>({}); // sections opened just now, up to where
  const unread = (t: Topic) =>
    open.includes(t.key) ? 0 : t.messages.filter((m) => m.kind === "user" && theirs(m) && m.id > Math.max(readId, seen[t.key] ?? 0)).length;
  // call it when `key` closes
  function leave(key: string) {
    const last = topics.find((t) => t.key === key)?.messages.at(-1)?.id;
    if (last) setSeen((s) => ({ ...s, [key]: last }));
  }
  return { unread, anyUnread: topics.some((t) => unread(t) > 0), leave };
}

// show the end of the open section when it's the last one, its start otherwise
export function scrollToOpen(list: RefObject<HTMLDivElement | null>) {
  const el = list.current;
  if (!el) return;
  const open = el.querySelector("[data-open]");
  if (open && open.nextElementSibling) el.scrollTop += open.getBoundingClientRect().top - el.getBoundingClientRect().top - 8;
  else el.scrollTop = el.scrollHeight;
}

export function Topics({
  topics,
  labels,
  open,
  unread,
  onOpen,
  them,
  side,
}: {
  topics: Topic[];
  labels: Record<string, TopicLabel>;
  open: string;
  unread: (t: Topic) => number;
  onOpen: (key: string) => void;
  them?: { name: string; photo: string | null };
  side?: SupportSide;
}) {
  return (
    <div className="space-y-1.5">
      {topics.map((t) => {
        const label = labels[t.key];
        if (t.key === open) {
          return (
            <section key={t.key} data-open="" aria-label={labelText(label)} className="pb-2">
              <h3 className="mb-2 flex items-baseline gap-2 border-b border-card-muted/25 px-0.5 pb-1.5 text-[11px]">
                <b className="min-w-0 truncate font-semibold text-card-heading">{label?.title ?? "Another deal"}</b>
                {label?.stage && <span className="flex-none text-[10px] text-card-muted">{label.stage}</span>}
              </h3>
              <Messages messages={t.messages} titles={{}} them={them} side={side} />
            </section>
          );
        }
        const n = unread(t);
        return (
          <button
            key={t.key}
            type="button"
            aria-expanded={false}
            onClick={() => onOpen(t.key)}
            className="flex w-full items-center gap-2 border border-card-muted/25 px-2.5 py-1.5 text-left text-[11px]"
          >
            <span className="min-w-0 flex-1 truncate">
              <b className="font-semibold text-card-text">{label?.title ?? "Another deal"}</b>
              {label?.stage && <span className="text-[10px] text-card-muted"> · {label.stage}</span>}
            </span>
            {n > 0 && (
              <span aria-label={`${n} new`} className="grid h-[15px] min-w-[15px] flex-none place-items-center rounded-full bg-[#E5262B] px-1 text-[9px] font-bold leading-none text-white">
                {n > 9 ? "9+" : n}
              </span>
            )}
            <span className="flex-none text-[10px] text-card-muted">
              <LocalTime iso={t.messages.at(-1)!.created_at} look="day" />
            </span>
            <span aria-hidden="true" className="flex-none text-card-muted">
              ›
            </span>
          </button>
        );
      })}
    </div>
  );
}
