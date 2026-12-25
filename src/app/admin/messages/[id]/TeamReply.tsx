"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Composer, Messages, sendProblem, useMessages } from "@/components/support/Conversation";
import { refreshBadges } from "@/lib/badges";
import { createClient } from "@/lib/supabase/client";
import type { SupportMessage } from "@/lib/support";

// The conversation, live, and our answer. They see it as CouldItBeThis.
export function TeamReply({
  chatId,
  userId,
  name,
  photo,
  waiting,
  messages: loaded,
  titles,
}: {
  chatId: string;
  userId: string;
  name: string;
  photo: string | null;
  waiting: boolean;
  messages: SupportMessage[];
  titles: Record<string, string>;
}) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { messages, add } = useMessages(chatId, loaded);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [doneAt, setDoneAt] = useState(0); // the newest message when Done was tapped
  const list = useRef<HTMLDivElement>(null);

  const newest = messages.at(-1)?.id ?? 0;
  const theirs = messages.findLast((m) => m.kind === "user");
  // waiting when it loaded, or they wrote since; not once it's answered or done
  const open = !!theirs && !theirs.from_team && theirs.id > doneAt && (waiting || theirs.id > (loaded.at(-1)?.id ?? 0));

  // opened. It still waits, with a reminder email, until it's answered or done.
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
    const seen = () => {
      if (document.visibilityState === "visible") supabase.rpc("team_seen", { p_chat: chatId }).then(() => {});
    };
    seen();
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, [supabase, chatId, newest]);

  async function send(body: string, photos: string[]) {
    const { data, error } = await supabase.rpc("team_reply", { p_chat: chatId, p_body: body, p_photos: photos });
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
        <Messages messages={messages} titles={titles} them={{ name, photo }} />
      </div>
      <div className="border-t border-card-muted/15 p-3">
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
