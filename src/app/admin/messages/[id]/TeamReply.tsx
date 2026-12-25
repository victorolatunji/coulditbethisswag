"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Composer, sendProblem, useMessages } from "@/components/support/Conversation";
import { labelText, scrollToOpen, Topics, useUnread } from "@/components/support/Topics";
import { refreshBadges } from "@/lib/badges";
import { createClient } from "@/lib/supabase/client";
import { byTopic, GENERAL, topicOf, type SupportMessage, type TopicLabel } from "@/lib/support";

// The conversation, live, in sections by what it's about, and our answer to
// the open one. They see it as CouldItBeThis.
export function TeamReply({
  chatId,
  userId,
  name,
  photo,
  waiting,
  readId,
  messages: loaded,
  labels,
}: {
  chatId: string;
  userId: string;
  name: string;
  photo: string | null;
  waiting: boolean;
  readId: number; // the last one our team has seen
  messages: SupportMessage[];
  labels: Record<string, TopicLabel>;
}) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { messages, add } = useMessages(chatId, loaded);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [doneAt, setDoneAt] = useState(0); // the newest message when Done was tapped
  const list = useRef<HTMLDivElement>(null);

  const newest = messages.at(-1)?.id ?? 0;
  const topics = useMemo(() => byTopic(messages), [messages]);
  const [about, setAbout] = useState(() => (loaded.length ? topicOf(loaded.at(-1)!) : GENERAL)); // the open section
  const { unread, anyUnread, leave } = useUnread(topics, [about], readId, (m) => !m.from_team);
  // a section where they had the last word: waiting when it loaded, or written
  // since; not once it's answered or done
  const open = topics.some((t) => {
    const last = t.messages.findLast((m) => m.kind === "user");
    return !!last && !last.from_team && last.id > doneAt && (waiting || last.id > (loaded.at(-1)?.id ?? 0));
  });

  // opened. It still waits, with a reminder email, until it's answered or done.
  useEffect(() => {
    scrollToOpen(list);
    if (anyUnread) return; // a closed section still has something new
    const seen = () => {
      if (document.visibilityState === "visible") supabase.rpc("team_seen", { p_chat: chatId }).then(() => {});
    };
    seen();
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, [supabase, chatId, newest, about, anyUnread]);

  async function send(body: string, photos: string[]) {
    const { data, error } = await supabase.rpc("team_reply", { p_chat: chatId, p_body: body, p_photos: photos, p_deal: about === GENERAL ? null : about });
    if (error) return sendProblem(error);
    add([data as SupportMessage]);
    refreshBadges();
    return null;
  }

  async function done() {
    setBusy(true);
    setError("");
    const { error } = await supabase.rpc("team_seen", { p_chat: chatId, p_done: true });
    setBusy(false);
    if (error) return setError(sendProblem(error));
    setDoneAt(newest);
    refreshBadges();
    router.refresh();
  }

  return (
    <div className="mt-2 bg-card text-card-text">
      <div ref={list} className="max-h-[52dvh] min-h-[120px] overflow-y-auto px-3.5 py-3">
        <Topics
          topics={topics}
          labels={labels}
          open={about}
          unread={unread}
          onOpen={(key) => {
            leave(about);
            setAbout(key);
          }}
          them={{ name, photo }}
        />
      </div>
      <div className="border-t border-card-muted/15 p-3">
        <p className="truncate pb-1 text-[10px] text-card-muted">
          Replying about <b className="font-semibold text-card-text">{labelText(labels[about])}</b>
        </p>
        <Composer folder={userId} placeholder="Reply as CouldItBeThis" send={send} />
        {open && (
          <button type="button" disabled={busy} onClick={done} className="mt-2 h-8 w-full border border-card-accent text-[11px] font-semibold text-card-heading disabled:opacity-60">
            Done, no answer needed
          </button>
        )}
        {error && <p className="pt-2 text-[11px] text-card-down">{error}</p>}
      </div>
    </div>
  );
}
