"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ReasonSheet, reportSheet } from "@/app/chats/[id]/ReasonSheet";
import { refreshBadges } from "@/lib/badges";
import { askForAlerts } from "@/lib/push";
import { createClient } from "@/lib/supabase/client";
import { byTopic, GENERAL, REPLY_TIME, topicOf, WRONG, type Help, type SupportMessage, type SupportSide, type SupportStart } from "@/lib/support";
import { BUBBLE, Composer, Messages, sendProblem, useMessages } from "./Conversation";
import { labelText, scrollToOpen, Topics, useUnread } from "./Topics";

const RECENT = 7 * 864e5; // still going: the box to write in is there straight away
const option = "flex w-full items-center justify-between gap-3 border border-card-muted/25 px-3 py-2 text-left text-[11px] font-medium";

// The pop-up chat with our team, from a deal (`deal`) or from Profile. First
// what it's about and a few likely questions, answered at once from the FAQ
// and the deal. "Still need help?" is what reaches a person. Nothing is sent
// before they tap Send, so Cancel leaves no trace.
export function TeamChat({ side, deal, onClose }: { side: SupportSide; deal?: string; onClose: () => void }) {
  const [start, setStart] = useState<SupportStart | null>(null);
  const [failed, setFailed] = useState(false);
  const [sent, setSent] = useState(false);
  const [view, setView] = useState<{ top: number; height: number } | null>(null);
  const card = useRef<HTMLDivElement>(null);

  // wrote to us: a good moment to offer alerts, so the answer isn't missed.
  // Not in a deal chat, where the card would cover the box to write in.
  function close() {
    onClose();
    if (sent && !deal) void askForAlerts(side, location.pathname, true);
  }

  const load = useCallback(
    () =>
      fetch(`/api/team-chat?side=${side}${deal ? `&deal=${deal}` : ""}`, { cache: "no-store", signal: AbortSignal.timeout(15_000) })
        .then(async (res) => {
          if (!res.ok) throw new Error(String(res.status));
          setStart((await res.json()) as SupportStart);
        })
        .catch(() => setFailed(true)),
    [side, deal],
  );
  useEffect(() => {
    void load();
  }, [load]);

  // the page behind stays still, and on phones the pop-up sits on the keyboard
  useEffect(() => {
    const vv = window.visualViewport;
    const phone = window.matchMedia("(max-width: 767px)");
    const fit = () => setView(vv && phone.matches ? { top: vv.offsetTop, height: vv.height } : null);
    fit();
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    card.current?.focus();
    return () => {
      root.style.overflow = before;
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
    };
  }, []);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Message our team"
      onKeyDown={(e) => e.key === "Escape" && close()}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 md:items-center"
      style={view ? { top: view.top, height: view.height, bottom: "auto" } : undefined}
    >
      <div ref={card} tabIndex={-1} className="flex h-[min(560px,92%)] w-full max-w-[440px] flex-col bg-card text-card-text outline-none">
        <header className="flex flex-none items-center justify-between gap-3 border-b border-card-muted/15 px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-[13px] font-semibold leading-tight text-card-heading">Message our team</h2>
            <p className="pt-0.5 text-[10px] text-card-muted">{REPLY_TIME}</p>
          </div>
          <button type="button" onClick={close} className="h-8 flex-none border border-card-accent px-3 text-[11px] font-semibold text-card-heading">
            {sent || start?.messages.length ? "Close" : "Cancel"}
          </button>
        </header>
        {start ? (
          <Chat side={side} preset={deal} start={start} reload={load} onSent={() => setSent(true)} />
        ) : failed ? (
          <div className="flex-1 px-4 py-4">
            <p className="text-[11px]">This didn&apos;t load. Check your connection.</p>
            <button
              type="button"
              onClick={() => {
                setFailed(false);
                void load();
              }}
              className="mt-3 h-8 bg-card-accent px-3 text-[11px] font-semibold text-card-accent-text"
            >
              Try again
            </button>
          </div>
        ) : (
          <div role="status" aria-label="Loading" className="flex-1 space-y-2 px-4 py-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-9 animate-pulse bg-card-muted/10" />
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

function Chat({ side, preset, start, reload, onSent }: { side: SupportSide; preset?: string; start: SupportStart; reload: () => Promise<void>; onSent: () => void }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [newChat, setNewChat] = useState<string | null>(null); // made by the first message
  const { messages, add } = useMessages(start.chatId ?? newChat, start.messages);
  // a deal's id, GENERAL, or "" (not picked yet). From Profile it starts on the
  // newest section, the box to write in there already if it's still going.
  const [about, setAbout] = useState(() => {
    if (preset) return preset;
    const last = start.messages.at(-1);
    return last ? topicOf(last) : start.deals.length ? "" : GENERAL;
  });
  const [writing, setWriting] = useState(() => {
    const last = preset ? undefined : start.messages.findLast((x) => x.kind === "user");
    return !!last && Date.now() - Date.parse(last.created_at) < RECENT;
  });
  // from a deal it starts clean: only that deal, the rest behind "Earlier messages"
  const [showAll, setShowAll] = useState(false);
  const [peek, setPeek] = useState(""); // the section open in there
  const [focus, setFocus] = useState(false);
  const [asked, setAsked] = useState<Help[]>([]); // answered automatically, just now
  const [topic, setTopic] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const deal = start.deals.find((d) => d.id === about);
  const help = deal ? deal.help : about ? start.help : [];
  const topics = useMemo(() => byTopic(messages), [messages]);
  const own = preset ? topics.find((t) => t.key === preset) : undefined;
  const listed = preset ? topics.filter((t) => t.key !== preset) : topics;
  const open = preset ? peek : about;
  const { unread, anyUnread, leave } = useUnread(topics, preset ? [preset, peek] : [about], start.readId, (m) => m.from_team);

  // on screen: everything in it counts as read. Not while the app is minimized,
  // or while a reply they haven't seen is in a closed section.
  const newest = messages.at(-1)?.id;
  useEffect(() => {
    if (!newest || anyUnread) return;
    const read = () => {
      if (document.visibilityState === "visible") supabase.rpc("team_read", { p_side: side }).then(() => refreshBadges());
    };
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [supabase, side, newest, anyUnread]);

  // the newest part in view
  useEffect(() => {
    scrollToOpen(list);
  }, [newest, asked.length, open, writing, showAll]);

  function pick(next: string, write = false) {
    leave(about);
    setAbout(next);
    setAsked([]);
    setTopic(null);
    setWriting(write);
  }
  // tapped a closed section: from Profile, go on with it
  function openTopic(key: string) {
    if (!preset) return pick(key, true);
    leave(peek);
    setPeek(key);
  }
  function write(from: string | null) {
    setTopic(from);
    setWriting(true);
    setFocus(true);
  }

  async function send(body: string, photos: string[]) {
    const { data, error } = await supabase.rpc("team_send", { p_side: side, p_body: body, p_deal: about && about !== GENERAL ? about : null, p_topic: topic, p_photos: photos });
    if (error) return sendProblem(error);
    const message = data as SupportMessage;
    setNewChat(message.chat_id);
    add([message]);
    setAsked([]);
    setTopic(null);
    onSent();
    return null;
  }

  return (
    <>
      <div ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
        {preset && !showAll && listed.length > 0 && (
          <button type="button" onClick={() => setShowAll(true)} className="mb-3 block text-[11px] text-card-muted underline underline-offset-2">
            Earlier messages
            {anyUnread && <b className="font-semibold text-card-heading"> (new reply)</b>}
          </button>
        )}
        {listed.length > 0 && (!preset || showAll) && (
          <div className="mb-4">
            <Topics topics={listed} labels={start.labels} open={open} unread={unread} onOpen={openTopic} side={side} />
          </div>
        )}
        {own && (
          <div className="mb-4">
            <Messages messages={own.messages} titles={{}} side={side} />
          </div>
        )}

        {!preset && start.deals.length > 0 && (
          <label className="block">
            <span className="block pb-1 text-[10px] font-medium uppercase text-card-muted">What&apos;s it about?</span>
            <select
              value={about}
              onChange={(e) => pick(e.target.value)}
              className="h-8 w-full border border-card-muted/30 bg-card px-2 text-[12px] text-card-text outline-none focus:border-card-accent"
            >
              <option value="" disabled>
                Pick one
              </option>
              {start.deals.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title} ({d.status})
                </option>
              ))}
              {about && about !== GENERAL && !deal && <option value={about}>{labelText(start.labels[about])}</option>}
              <option value={GENERAL}>Something else</option>
            </select>
          </label>
        )}
        {preset && deal && !writing && (
          <p className="truncate text-[11px] text-card-muted">
            About <b className="font-semibold text-card-text">{deal.title}</b> · {deal.status}
          </p>
        )}

        {about && !writing && (
          <div className="mt-3 space-y-1.5">
            {deal && (
              <button type="button" onClick={() => (deal.canReport ? setReporting(true) : write(WRONG))} className={`${option} text-card-heading`}>
                {WRONG} <span aria-hidden="true">›</span>
              </button>
            )}
            {help
              .filter((h) => !asked.includes(h))
              .map((h) => (
                <button key={h.q} type="button" onClick={() => setAsked((a) => [...a, h])} className={option}>
                  {h.q} <span aria-hidden="true">›</span>
                </button>
              ))}
            {!asked.length && (
              <button type="button" onClick={() => write(null)} className={option}>
                Ask something else <span aria-hidden="true">›</span>
              </button>
            )}
          </div>
        )}

        {asked.length > 0 && (
          <ul className="mt-3 space-y-2" aria-live="polite">
            {asked.map((h) => (
              <li key={h.q} className={`${BUBBLE} px-3 py-2`}>
                <p className="text-[10px] font-medium uppercase text-surface-muted">Automatic</p>
                <p className="pt-0.5 text-[11px] font-semibold">{h.q}</p>
                <p className="pt-0.5 text-[11px] leading-snug">{h.a}</p>
              </li>
            ))}
          </ul>
        )}
        {asked.length > 0 && !writing && (
          <button type="button" onClick={() => write(asked.at(-1)!.q)} className="mt-2 h-8 w-full bg-card-accent text-[11px] font-semibold text-card-accent-text">
            Still need help?
          </button>
        )}
      </div>

      {writing && (
        <div className="flex-none border-t border-card-muted/15 px-3 pt-2" style={{ paddingBottom: "calc(8px + env(safe-area-inset-bottom, 0px))" }}>
          <p className="truncate pb-1 text-[10px] text-card-muted">
            About <b className="font-semibold text-card-text">{labelText(start.labels[about])}</b>
          </p>
          {deal?.active && !deal.paused && (
            <p className="pb-1.5 text-[10px] text-card-muted">
              A message doesn&apos;t pause the deal.{" "}
              {deal.canReport && (
                <button type="button" onClick={() => setReporting(true)} className="font-semibold text-card-heading underline underline-offset-2">
                  {WRONG}?
                </button>
              )}
            </p>
          )}
          <Composer folder={start.me} placeholder="Write to our team" focus={focus} send={send} />
        </div>
      )}

      {reporting && deal && (
        // Escape goes back to the chat, not out of it
        <div
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.stopPropagation();
            setReporting(false);
          }}
        >
          <ReasonSheet
            sheet={reportSheet(deal.id)}
            dealId={deal.id}
            onClose={() => setReporting(false)}
            onDone={() => {
              setReporting(false);
              setAsked([]);
              onSent();
              void reload();
              router.refresh(); // the deal behind it is on hold now
            }}
          />
        </div>
      )}
    </>
  );
}
