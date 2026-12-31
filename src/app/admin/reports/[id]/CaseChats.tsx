"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Composer, Messages, sendProblem, useMessages } from "@/components/support/Conversation";
import type { AdminCase, CaseChat } from "@/lib/admin";
import { refreshBadges } from "@/lib/badges";
import { teamName } from "@/lib/cases";
import { freshen } from "@/lib/fresh";
import { createClient } from "@/lib/supabase/client";
import type { SupportMessage, SupportSide } from "@/lib/support";

const SIDES: SupportSide[] = ["client", "shopper"];

// The case's two chats, one tap apart. What's typed for one side stays with
// that side: both boxes are always there, only one shows.
export function CaseChats({ id, open, chats, name, start }: { id: string; open: boolean; chats: AdminCase["chats"]; name: string; start: SupportSide }) {
  const [side, setSide] = useState(start);
  const [waits, setWaits] = useState<Record<SupportSide, boolean>>({ client: !!chats.client?.waiting, shopper: !!chats.shopper?.waiting });
  return (
    <section className="mt-3">
      {/* the open one is white and runs into its chat, the other is only an outline */}
      <div role="tablist" className="grid grid-cols-2">
        {SIDES.map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={side === s}
            onClick={() => setSide(s)}
            className={`flex h-9 min-w-0 items-center gap-2 px-3.5 text-left text-[11px] ${side === s ? "bg-card text-card-heading" : "border border-b-0 border-line text-text hover:text-heading"}`}
          >
            <span className="flex-none text-[10px] font-bold uppercase tracking-wide">{s === "client" ? "Client" : "Shopper"}</span>
            <span className="min-w-0 flex-1 truncate">{chats[s]?.name ?? "gone"}</span>
            {waits[s] && <span aria-label="Waiting for an answer" className="size-2 flex-none rounded-full bg-[#E5262B]" />}
          </button>
        ))}
      </div>
      <div className="bg-card text-card-text">
        {SIDES.map((s) => (
          <div key={s} hidden={side !== s}>
            {chats[s] ? (
              <OneChat report={id} side={s} chat={chats[s]} open={open} shown={side === s} onWait={(w) => setWaits((now) => (now[s] === w ? now : { ...now, [s]: w }))} />
            ) : (
              <p className="px-3.5 py-3 text-[11px] text-card-muted">This account is gone.</p>
            )}
          </div>
        ))}
        {open && <OurName name={name} />}
      </div>
    </section>
  );
}

function OneChat({ report, side, chat, open, shown, onWait }: { report: string; side: SupportSide; chat: CaseChat; open: boolean; shown: boolean; onWait: (waiting: boolean) => void }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { messages, add } = useMessages(chat.id, chat.messages, "case_messages");
  const [doneAt, setDoneAt] = useState(0); // the newest message when Done was tapped
  const [error, setError] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const newest = messages.at(-1)?.id ?? 0;
  const loaded = chat.messages.at(-1)?.id ?? 0;
  // they had the last word
  const last = messages.findLast((m) => m.kind === "user");
  const waiting = open && !!last && !last.from_team && last.id > doneAt && (chat.waiting || last.id > loaded);

  useEffect(() => onWait(waiting)); // the red dot on its tab
  useEffect(() => {
    if (!shown) return;
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
    const seen = () => {
      if (document.visibilityState === "visible") supabase.rpc("case_read", { p_report: report, p_side: side }).then(() => {});
    };
    seen();
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, [supabase, report, side, shown, newest]);

  // reopened, or decided on another device: the page changes too
  const line = messages.findLast((m) => m.kind === "system")?.id ?? 0;
  useEffect(() => {
    if (line > loaded) freshen(router.refresh);
  }, [line, loaded, router]);

  async function send(body: string, photos: string[]) {
    const { data, error } = await supabase.rpc("case_reply", { p_report: report, p_side: side, p_body: body, p_photos: photos });
    if (error) return sendProblem(error);
    add([data as SupportMessage]);
    refreshBadges();
    return null;
  }
  async function done() {
    setError("");
    const { error } = await supabase.rpc("case_read", { p_report: report, p_side: side, p_done: true });
    if (error) return setError(sendProblem(error));
    setDoneAt(newest);
    refreshBadges();
  }

  return (
    <>
      <div ref={list} className="max-h-[44dvh] min-h-[120px] overflow-y-auto overscroll-contain px-3.5 py-3">
        <Messages messages={messages} titles={{}} them={{ name: chat.name, photo: chat.photo }} />
      </div>
      {open && (
        <div className="border-t border-card-muted/15 px-3 pt-3">
          <Composer folder={chat.userId} placeholder={`Reply to the ${side}`} send={send} />
          {waiting && (
            <button type="button" onClick={done} className="mt-1.5 block text-[10px] font-semibold text-card-muted underline underline-offset-2">
              No answer needed
            </button>
          )}
          {error && <p className="pt-2 text-[11px] text-card-down">{error}</p>}
        </div>
      )}
    </>
  );
}

// The name they see on our messages. New ones only: what's sent keeps its name.
function OurName({ name }: { name: string }) {
  const router = useRouter();
  const [edit, setEdit] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("set_case_name", { p_name: edit });
    setBusy(false);
    if (error) return setError(sendProblem(error));
    setEdit(null);
    router.refresh();
  }
  if (edit === null) {
    return (
      <p className="px-3 pb-2.5 pt-1.5 text-[10px] text-card-muted">
        They see {teamName(name)}.{" "}
        <button type="button" onClick={() => setEdit(name)} className="font-semibold text-card-heading underline underline-offset-2">
          Change name
        </button>
      </p>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="px-3 pb-3 pt-2"
    >
      <div className="flex gap-1.5">
        <input
          autoFocus
          value={edit}
          maxLength={40}
          onChange={(e) => setEdit(e.target.value)}
          aria-label="Name in every case"
          className="h-8 min-w-0 flex-1 border border-card-muted/30 bg-transparent px-2.5 text-[12px] outline-none focus:border-card-accent"
        />
        <button type="submit" disabled={busy || edit.trim().length < 2} className="h-8 flex-none bg-card-accent px-3 text-[11px] font-semibold text-card-accent-text disabled:opacity-60">
          Save
        </button>
      </div>
      {error && <p className="pt-1.5 text-[11px] text-card-down">{error}</p>}
    </form>
  );
}
