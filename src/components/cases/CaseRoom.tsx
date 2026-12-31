"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ReasonSheet, type Sheet } from "@/app/chats/[id]/ReasonSheet";
import { useFit } from "@/app/chats/[id]/useFit";
import { QuestionMark } from "@/components/brand/Wordmark";
import { Composer, Messages, sendProblem, useMessages } from "@/components/support/Conversation";
import { ItemPhoto } from "@/components/ui/ItemPhoto";
import { refreshBadges } from "@/lib/badges";
import { CASE_KIND, CASE_OUTCOME, teamName, type Case } from "@/lib/cases";
import { freshen } from "@/lib/fresh";
import { askForAlerts } from "@/lib/push";
import { createClient } from "@/lib/supabase/client";
import type { SupportMessage } from "@/lib/support";

const small = "flex-none border border-card-accent px-2 py-1 text-[10px] font-semibold text-card-heading";

// One case, for its client or its shopper: the deal on top, their own chat
// with our team under it. Laid out like the deal chat (ChatRoom).
export function CaseRoom({ c }: { c: Case }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { messages, add } = useMessages(c.chatId, c.messages, "case_messages");
  const { box, keyboardDown } = useFit();
  const [typing, setTyping] = useState(false); // keyboard up: only the first line of the summary stays
  const [reopening, setReopening] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const open = c.status === "open";
  const shopper = c.side === "shopper";
  const newest = messages.at(-1)?.id ?? 0;

  // on screen: read. Not while the app is minimized.
  useEffect(() => {
    const read = () => {
      if (document.visibilityState === "visible") supabase.rpc("case_read", { p_report: c.id }).then(() => refreshBadges());
    };
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [supabase, c.id, newest]);

  // a line from the app itself (a return, the decision): the top changes too
  const lastLine = messages.findLast((m) => m.kind === "system")?.id ?? 0;
  const known = c.messages.findLast((m) => m.kind === "system")?.id ?? 0;
  useEffect(() => {
    if (lastLine > known) freshen(router.refresh);
  }, [lastLine, known, router]);

  useEffect(() => {
    const el = list.current;
    if (el && atEnd.current) el.scrollTop = el.scrollHeight;
  }, [newest]);

  // the box to write in grew, or the keyboard came up: the newest message stays in view
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const watch = new ResizeObserver(() => {
      if (atEnd.current) el.scrollTop = el.scrollHeight;
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // a good moment to offer alerts, so our answer isn't missed
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => void askForAlerts(c.side, location.pathname, true), 2500);
    return () => clearTimeout(t);
  }, [open, c.side]);

  async function send(body: string, photos: string[]) {
    const { data, error } = await supabase.rpc("case_send", { p_report: c.id, p_body: body, p_photos: photos });
    if (error) {
      router.refresh(); // most likely closed just now
      return sendProblem(error);
    }
    atEnd.current = true;
    add([data as SupportMessage]);
    return null;
  }

  const reopen: Sheet = {
    title: "Reopen this case?",
    intro: "Our team takes another look. You can do this once.",
    choices: [{ id: "reopen", label: "Reopen", outcome: "" }],
    confirm: "Reopen case",
    note: { placeholder: "What did we miss?", max: 1000 },
    run: (_, note) => supabase.rpc("reopen_case", { p_report: c.id, p_why: note }),
  };

  const state = c.back
    ? shopper
      ? c.back.to === "shopper"
        ? "The client is sending the piece back to you."
        : "The client is sending the piece back to us."
      : "Send it back with our label. Your refund goes out once it's back."
    : open
      ? shopper
        ? "On hold while our team looks into it. Tell us your side."
        : "We answer within 24 hours, then at least every 2 days."
      : `${CASE_OUTCOME[c.status]}${c.refund ? `: ${c.refund}` : ""}`;

  return (
    <div
      className="fixed inset-x-0 top-0 bottom-0 z-30 flex flex-col bg-bg md:static md:bottom-auto md:z-auto md:mx-auto md:h-[calc(100dvh-65px)] md:max-w-[720px]"
      style={box ? { top: box.top, height: box.height } : undefined}
    >
      <div className="min-h-0 flex-initial overflow-y-auto border-b border-line px-4 pb-3 pt-[calc(14px+var(--safe-top))] md:pt-5">
        <div className="flex items-center gap-3">
          <Link href={shopper ? "/shopper/profile" : "/me"} aria-label="Back to Profile" className="-ml-2 grid size-8 flex-none place-items-center text-[14px] text-heading">
            ‹
          </Link>
          <span aria-hidden="true" className={`grid size-8 flex-none place-items-center rounded-full border ${shopper ? "border-cobalt/25 bg-white text-cobalt" : "border-white/25 bg-cobalt text-white"}`}>
            <QuestionMark size={17} />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[12px] font-semibold leading-tight text-heading">Case {c.no}</h1>
            <p className="truncate text-[11px] text-text">{teamName(c.team)}</p>
          </div>
        </div>

        {/* the deal it's about */}
        <div className="mt-3 bg-card text-card-text">
          <div className="flex items-center gap-3 px-3 py-2">
            {c.picture && (
              <span className="grid size-10 flex-none place-items-center overflow-hidden">
                {c.picture.cutOut ? (
                  <ItemPhoto src={c.picture.src} alt="" px={40} className="max-h-10 w-10" />
                ) : (
                  // a private link that expires, so it's shown as it is
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.picture.src} alt="" className="size-10 object-cover" />
                )}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-semibold">{c.title}</p>
              <p className="truncate text-[10px] text-card-muted">{[c.amount, c.step].filter(Boolean).join(" · ")}</p>
            </div>
            <Link href={`${shopper ? "/shopper" : ""}/chats/${c.dealId}`} className={small}>
              Deal chat
            </Link>
          </div>
          {!typing && (
            <div className="border-t border-card-muted/15 px-3 py-2 text-[11px]">
              <p className="font-semibold">Problem: {CASE_KIND[c.kind] ?? "Something else"}</p>
              <p className={open ? "pt-0.5 text-[10px] text-card-muted" : "pt-0.5 font-semibold text-card-heading"}>{state}</p>
              {c.photos.length > 0 && (
                <div className="mt-1.5 flex gap-1.5">
                  {c.photos.map((u) => (
                    <a key={u} href={u} target="_blank" rel="noreferrer" aria-label="Open photo" className="size-10 flex-none overflow-hidden bg-card-muted/15">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={u} alt="" className="size-full object-cover" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
          {/* our label, to send it back */}
          {c.back?.mine && !typing && (
            <div className="border-t border-card-muted/15 p-2">
              {c.back.label && (
                <a href={c.back.label} target="_blank" rel="noreferrer" className="grid h-8 w-full place-items-center bg-card-accent text-[11px] font-semibold text-card-accent-text">
                  Get the return label
                </a>
              )}
              {(c.back.courier || c.back.tracking) && (
                <div className="flex items-center justify-between gap-3 px-1 pt-2">
                  <p className="min-w-0 text-[11px]">
                    <span className="block text-[10px] uppercase text-card-muted">{c.back.courier ?? "Tracking"}</span>
                    {c.back.tracking && <span className="block select-all break-all font-semibold leading-tight">{c.back.tracking}</span>}
                  </p>
                  {c.back.url && (
                    <a href={c.back.url} target="_blank" rel="noopener noreferrer" className={small}>
                      Track it
                    </a>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        }}
        className="min-h-20 flex-1 overflow-y-auto overscroll-contain bg-card px-4 py-3 text-card-text"
      >
        <Messages messages={messages} titles={{}} side={c.side} />
      </div>

      <div className="flex-none border-t border-card-muted/15 bg-card px-3 pt-2 text-card-text md:px-4" style={{ paddingBottom: "calc(8px + env(safe-area-inset-bottom, 0px))" }}>
        {open ? (
          <div
            onFocus={(e) => e.target instanceof HTMLTextAreaElement && setTyping(true)}
            onBlur={() => {
              setTyping(false);
              keyboardDown();
            }}
          >
            <Composer folder={c.me} placeholder="Write to our team" send={send} />
          </div>
        ) : (
          <div className="flex min-h-8 items-center justify-center gap-3 text-[11px]">
            <p className="font-semibold">Case closed. View only.</p>
            {c.canReopen && (
              <button type="button" onClick={() => setReopening(true)} className="h-8 flex-none border border-card-accent px-3 text-[11px] font-semibold text-card-heading">
                Reopen
              </button>
            )}
          </div>
        )}
      </div>

      {reopening && (
        <ReasonSheet
          sheet={reopen}
          dealId={c.dealId}
          onClose={() => setReopening(false)}
          onDone={() => {
            setReopening(false);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
