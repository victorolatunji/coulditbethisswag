"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { DEAL_STAGES, END_LABELS, initials, ruleLine, STAGE_KEYS, stageName, startsIn, type ChatMessage, type DealChat } from "@/lib/chats";
import { LocalTime } from "@/components/ui/LocalTime";
import { ItemPhoto } from "@/components/ui/ItemPhoto";
import { refreshBadges } from "@/lib/badges";
import { freshen, useComingBack } from "@/lib/fresh";
import { createClient } from "@/lib/supabase/client";
import { AskToPay } from "./AskToPay";
import { BuyerChoice } from "./BuyerChoice";
import { DealActions } from "./DealActions";
import { FinishDeal } from "./FinishDeal";
import { AskPrice, NewPrice } from "./NewPrice";
import { SendReceipt } from "./SendReceipt";
import { ShipDeal } from "./ShipDeal";
import { SendShipReceipt } from "./ShipReceipt";

// The chat itself, laid out in three stacked parts so nothing overlaps:
// the deal (who, what, progress) at the top, the messages scrolling in
// their own space in the middle, and the send box at the bottom. On a
// phone it fits the part of the screen the keyboard leaves free.
// Messages are live: Supabase sends each new one to both people at once.
export function ChatRoom({ chat }: { chat: DealChat }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  // messages that arrived live since the page loaded
  const [live, setLive] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [acting, setActing] = useState(false);
  const [finishedHere, setFinishedHere] = useState(false);
  const [open, setOpen] = useState(chat.status !== "active"); // an ended deal opens on its details
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);
  const [typing, setTyping] = useState(false); // keyboard up: the deal folds to one line
  const listRef = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true); // reading the newest message, not further up

  // everything loaded with the page, plus live ones, once each, oldest first
  const messages = useMemo(() => {
    const byId = new Map<number, ChatMessage>();
    for (const m of [...chat.messages, ...live]) byId.set(m.id, m);
    return [...byId.values()].sort((a, b) => a.id - b.id);
  }, [chat.messages, live]);

  // opened (and each new message while it's on screen): the chat counts as
  // read, so its red number goes away. Not while the app is minimized: then
  // it waits until you're back.
  useEffect(() => {
    const read = () => {
      if (document.visibilityState === "visible") supabase.rpc("mark_read", { p_deal: chat.id }).then(() => refreshBadges());
    };
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [supabase, chat.id, messages.length]);

  // whatever came in while the phone had the app frozen or offline
  const addMissed = useEffectEvent((rows: ChatMessage[]) => {
    const missed = rows.filter((r) => !messages.some((m) => m.id === r.id));
    if (!missed.length) return;
    setLive((prev) => [...prev, ...missed]);
    if (missed.some((m) => m.kind === "system")) freshen(router.refresh);
  });
  const [catchUps, setCatchUps] = useState(0);
  useEffect(() => {
    if (!catchUps) return;
    let stop = false;
    (async () => {
      for (const pause of [0, 2000, 5000, 15_000]) {
        if (pause) await new Promise((done) => setTimeout(done, pause));
        if (stop) return;
        const { data } = await supabase
          .from("messages")
          .select("id, sender_id, kind, body, created_at")
          .eq("deal_id", chat.id)
          .order("id", { ascending: false })
          .limit(50);
        if (stop) return;
        if (data) return addMissed(data as ChatMessage[]);
      }
    })();
    return () => {
      stop = true;
    };
  }, [supabase, chat.id, catchUps]);
  useComingBack(() => setCatchUps((n) => n + 1));

  // live: listen for new messages on this deal
  useEffect(() => {
    const channel = supabase
      .channel(`deal:${chat.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `deal_id=eq.${chat.id}` },
        (payload) => {
          const m = payload.new as ChatMessage;
          setLive((prev) => [...prev, m]);
          // a deal update (new stage): reload the pinned deal
          if (m.kind === "system") freshen(router.refresh);
        },
      )
      // connected, or connected again: get what was sent in between
      .on("system", {}, (p) => p.status === "ok" && setCatchUps((n) => n + 1))
      .subscribe((status) => status === "SUBSCRIBED" && setCatchUps((n) => n + 1));
    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, chat.id, router]);

  // newest message in view, unless you're reading further up
  useEffect(() => {
    const el = listRef.current;
    if (el && atEnd.current) el.scrollTop = el.scrollHeight;
  }, [messages, box, open]);

  // phone: follow the visible screen, so the send box sits on the keyboard
  useEffect(() => {
    const vv = window.visualViewport;
    const mq = window.matchMedia("(min-width: 768px)");
    const fit = () => setBox(vv && !mq.matches ? { top: vv.offsetTop, height: vv.height } : null);
    fit();
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    mq.addEventListener("change", fit);
    // the page behind the chat never scrolls: iPhones can leave it shifted
    // after the keyboard closes (the big empty space)
    const root = document.documentElement;
    const before = root.style.overflow;
    if (!mq.matches) root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before;
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
      mq.removeEventListener("change", fit);
    };
  }, []);

  // keyboard closed: put the page back where it belongs
  function keyboardDown() {
    setTyping(false);
    setTimeout(() => {
      window.scrollTo(0, 0);
      const vv = window.visualViewport;
      if (vv && !window.matchMedia("(min-width: 768px)").matches) setBox({ top: vv.offsetTop, height: vv.height });
    }, 120);
  }

  async function send() {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError("");
    const { data, error } = await supabase
      .from("messages")
      .insert({ deal_id: chat.id, body })
      .select("id, sender_id, kind, body, created_at")
      .single();
    setSending(false);
    if (error) {
      // most likely the deal just ended
      setError("Couldn't send. This deal may have ended.");
      router.refresh();
      return;
    }
    atEnd.current = true;
    setLive((prev) => [...prev, data as ChatMessage]);
    // anything typed while it was sending stays
    setText((now) => (now.trim() === body ? "" : now));
  }

  // shopper: move the deal to its next stage
  async function nextStage() {
    setActing(true);
    setError("");
    // starting to source charges the client's card first, so that goes
    // through our server
    const problem =
      chat.stage === 0 && chat.payState
        ? await fetch("/api/pay/charge", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ deal: chat.id }),
          })
            .then(async (r) => (r.ok ? null : ((await r.json()).error as string)))
            .catch(() => "Couldn't reach us. Try again.")
        : ((await supabase.rpc("set_deal_stage", { p_deal: chat.id, p_stage: STAGE_KEYS[chat.stage + 1] })).error?.message ?? null);
    setActing(false);
    if (problem) setError(problem);
    else router.refresh();
  }

  const active = chat.status === "active";
  const held = chat.held && active; // our team stopped it
  const step = stageName(chat.stage, chat.reviewing, held && chat.myRole === "client");
  const delivered = chat.stage === DEAL_STAGES.length - 1;
  const reportOpen = chat.report?.status === "open";
  // paused while a cancel request waits for the shopper's answer, a report for ours, or a new price for the client's
  const canMove = active && chat.myRole === "shopper" && !delivered && !chat.cancelRequest && chat.review !== "waiting" && !reportOpen && !chat.newPrice && (!held || chat.stage >= 3);
  const canFinish = active && chat.myRole === "client" && chat.stage >= 3 && !reportOpen; // at Shipped it asks "Has it arrived?"
  const toBuy = chat.stage === 1 && !!chat.buying && chat.buying.paid === null;
  const rule = ruleLine(chat);
  const ended = `Ended · ${(chat.endReason && END_LABELS[chat.endReason]) || chat.status}`;

  return (
    <div
      className="fixed inset-x-0 top-0 bottom-0 z-30 flex flex-col bg-bg md:static md:bottom-auto md:z-auto md:mx-auto md:h-[calc(100dvh-65px)] md:max-w-[720px]"
      style={box ? { top: box.top, height: box.height } : undefined}
    >
      {/* top: who and what, then the deal. It takes the room it needs, and
          the messages always keep a few lines. */}
      <div className="min-h-0 flex-initial overflow-y-auto border-b border-line px-4 pb-3 pt-[calc(14px+var(--safe-top))] md:pt-5">
        <div className="flex items-center gap-3">
          <Link
            href={chat.myRole === "shopper" ? "/shopper/deals" : "/orders?tab=orders"}
            aria-label={chat.myRole === "shopper" ? "Back to deals" : "Back to Orders"} className="-ml-2 grid size-8 flex-none place-items-center text-[14px] text-heading">
            ‹
          </Link>
          <span className="grid size-8 flex-none place-items-center overflow-hidden rounded-full bg-white text-[10px] font-bold text-cobalt">
            {chat.other.photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={chat.other.photo} alt="" className="size-full object-cover" />
            ) : (
              initials(chat.other.name)
            )}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[12px] font-semibold leading-tight text-heading">{chat.title}</h1>
            <p className="truncate text-[11px] text-text">
              with {chat.other.name}
              {chat.other.city && `, ${chat.other.city}`}
            </p>
          </div>
        </div>

        {/* the pinned deal: one slim line, tap for details */}
        <div className="mt-3 bg-card text-card-text">
          <button
            type="button"
            onClick={() => setOpen(typing ? true : !open)}
            aria-expanded={open}
            className="flex w-full items-center gap-3 px-3 py-2 text-left"
          >
            <span className="flex-none text-[10px] font-bold uppercase text-card-muted">Deal</span>
            <span className="min-w-0 flex-1 truncate text-[11px] font-semibold">
              {!active ? ended : reportOpen || (held && chat.myRole === "shopper") ? `${step} · On hold` : `${step} · step ${chat.stage + 1} of ${DEAL_STAGES.length}`}
            </span>
            <span className="flex-none border border-card-accent px-2 py-0.5 text-[10px] font-semibold text-card-heading">
              {open && !typing ? "Hide" : "Details"}
            </span>
          </button>
          {/* progress */}
          <div className="grid grid-cols-5 gap-0.5 px-3 pb-2" aria-hidden="true">
            {DEAL_STAGES.map((s, i) => (
              <span key={s} className={`h-1 ${i <= chat.stage ? "bg-card-accent" : "bg-card-muted/25"}`} />
            ))}
          </div>
          {/* what can still be cancelled, for where the deal is now */}
          {!typing && rule && <p className="px-3 pb-2 text-[10px] text-card-muted">{rule}</p>}
          {open && !typing && (
            <>
              <ol className="grid grid-cols-5 border-t border-card-muted/15 text-center">
                {DEAL_STAGES.map((s, i) => (
                  <li key={s} className={`py-1.5 text-[10px] font-semibold uppercase ${i <= chat.stage ? "text-card-heading" : "text-card-muted/70"}`}>
                    {stageName(i, chat.reviewing)}
                  </li>
                ))}
              </ol>
              <div className="flex border-t border-card-muted/15">
                {chat.picture && (
                  <div className="grid w-24 flex-none place-items-center border-r border-card-muted/15 p-2">
                    {chat.picture.cutOut ? (
                      <ItemPhoto src={chat.picture.src} alt={chat.title} px={80} className="max-h-20 w-20" />
                    ) : (
                      // a private link that expires, so it's shown as it is
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={chat.picture.src} alt={chat.title} className="max-h-20 w-20 object-contain" />
                    )}
                  </div>
                )}
                <dl className="grid min-w-0 flex-1 grid-cols-2 gap-px bg-card-muted/15">
                  {chat.details.map((d) => (
                    <div key={d.label} className="bg-card px-3 py-1.5 odd:last:col-span-2">
                      <dt className="text-[10px] uppercase text-card-muted">{d.label}</dt>
                      <dd className="text-[11px] font-semibold leading-tight">{d.value}</dd>
                      {d.note && <dd className="pt-0.5 text-[10px] leading-tight text-card-muted">{d.note}</dd>}
                    </div>
                  ))}
                </dl>
              </div>
            </>
          )}
          {/* once shipped: who carries it and its number */}
          {chat.tracking && !typing && (open || active) && (
            <div className="flex items-center justify-between gap-3 border-t border-card-muted/15 px-3 py-1.5">
              <p className="min-w-0 text-[11px]">
                <span className="block text-[10px] uppercase text-card-muted">{chat.tracking.courier}</span>
                <span className="block select-all break-all font-semibold leading-tight">{chat.tracking.number}</span>
              </p>
              {chat.tracking.url && (
                <a
                  href={chat.tracking.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-none border border-card-accent px-2 py-1 text-[10px] font-semibold text-card-heading"
                >
                  Track it
                </a>
              )}
            </div>
          )}
          {/* the next step on the deal, for whoever takes it. Shipping asks for
              the tracking number, and it can be corrected on the way. */}
          {active && chat.myRole === "shopper" && !typing && ((canMove && chat.stage === 2 && !chat.reviewing) || chat.stage === 3) && <ShipDeal chat={chat} />}
          {/* Checked needs the receipt first, or our team asked for another one */}
          {chat.myRole === "shopper" && !typing && ((canMove && chat.stage === 1 && !toBuy) || ((chat.receipt?.status === "again" || chat.receipt?.status === "strike") && ((active && (!held || chat.stage >= 3)) || chat.status === "completed"))) && (
            <SendReceipt chat={chat} />
          )}
          {/* we pay for the item: the shopper tells us where */}
          {toBuy && canMove && !typing && <AskToPay key={`${chat.buying!.asked}${chat.buying!.refused}`} chat={chat} />}
          {/* the price went up before anyone bought it */}
          {chat.newPrice && !typing && <NewPrice chat={chat} />}
          {canMove && chat.canAskPrice && !typing && <AskPrice chat={chat} />}
          {/* the shipping receipt, when it didn't come with Shipped or our team asked again */}
          {chat.shipReceipt && !typing && (chat.shipReceipt.status === "none" || chat.shipReceipt.status === "again") && chat.stage >= 3 && (active || chat.status === "completed") && (
            <SendShipReceipt chat={chat} />
          )}
          {canMove && chat.buyer === "ask" && !typing && <BuyerChoice chat={chat} />}
          {canMove && ((chat.stage === 0 && !startsIn(chat) && chat.buyer !== "ask") || chat.stage === 3) && !typing && (
            <div className="border-t border-card-muted/15 p-2">
              <button
                type="button"
                disabled={acting}
                onClick={nextStage}
                className="h-8 w-full bg-card-accent text-[11px] font-semibold text-card-accent-text disabled:opacity-60"
              >
                Mark as {DEAL_STAGES[chat.stage + 1]}
              </button>
            </div>
          )}
          {/* client: confirm it arrived and rate (required) */}
          {/* (kept on screen after finishing, so the thank-you popup stays
              open while the chat reloads as ended) */}
          {(canFinish || finishedHere) && !typing && <FinishDeal chat={chat} onFinished={() => setFinishedHere(true)} />}
          {!typing && active && chat.myRole === "client" && delivered && reportOpen && (
            <p className="border-t border-card-muted/15 px-3 py-2 text-[11px] text-card-muted">
              Finishing is paused while our team reviews your report.
            </p>
          )}
          {/* cancel, request cancel, can't get it, report a problem */}
          {!typing && <DealActions chat={chat} />}
        </div>
      </div>

      {/* middle: the messages, scrolling on their own */}
      <div
        ref={listRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        }}
        className="min-h-20 flex-1 overflow-y-auto overscroll-contain">
        <ol className="space-y-1.5 px-4 py-3">
          {messages.map((m, i) => {
            const time = <LocalTime iso={m.created_at} />;
            if (m.kind === "system") {
              return (
                <li key={m.id} className="py-1 text-center text-[10px] text-text/80">
                  {/* written once for both sides: to the client it says "your" */}
                  {chat.myRole === "client" ? m.body.replace("The deal waits for the client.", "The deal waits for your answer.") : m.body} <span className="text-text/50">· {time}</span>
                </li>
              );
            }
            const mine = m.sender_id === chat.me;
            // the other person's photo, once at the start of each run of their messages
            const prev = messages[i - 1];
            const firstOfRun = !mine && (!prev || prev.kind === "system" || prev.sender_id !== m.sender_id);
            return (
              <li key={m.id} className={`flex items-end gap-1.5 ${mine ? "justify-end" : "justify-start"} ${firstOfRun && i > 0 ? "pt-1.5" : ""}`}>
                {!mine && (
                  <span aria-hidden="true" className={`grid size-6 flex-none place-items-center self-start overflow-hidden rounded-full text-[9px] font-bold ${firstOfRun ? "bg-white text-cobalt" : "invisible"}`}>
                    {firstOfRun &&
                      (chat.other.photo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={chat.other.photo} alt="" loading="lazy" className="size-full object-cover" />
                      ) : (
                        initials(chat.other.name)
                      ))}
                  </span>
                )}
                <div className={`max-w-[85%] whitespace-pre-wrap break-words px-2.5 py-1 text-[11px] leading-snug ${mine ? "bg-white text-cobalt" : "bg-dock text-white"}`}>
                  {m.body}
                  {/* the time sits on the last line, so short messages stay one flat line */}
                  <span className={`float-right ml-2.5 pt-0.5 text-[10px] leading-[14px] ${mine ? "text-cobalt/60" : "text-white/50"}`}>{time}</span>
                </div>
              </li>
            );
          })}
          {active && <li className="pt-2 text-center text-[10px] text-text/60">Turns view only when the deal ends.</li>}
        </ol>
      </div>

      {/* bottom, once the deal has ended: a clear view-only bar where the send box was */}
      {!active && (
        <p
          className="flex-none border-t border-line px-4 pt-2.5 text-center text-[11px] font-semibold text-heading"
          style={{ paddingBottom: "calc(10px + env(safe-area-inset-bottom, 0px))" }}
        >
          Deal ended. This chat is view only.
        </p>
      )}

      {/* bottom: send box (only while the deal is open) */}
      {active && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="flex-none border-t border-line px-3 pt-2 md:px-4"
          style={{ paddingBottom: "calc(8px + env(safe-area-inset-bottom, 0px))" }}
        >
          {error && (
            <p role="alert" className="pb-2 text-[11px] text-down">
              {error}
            </p>
          )}
          <div className="flex items-center gap-1.5">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={`Message ${chat.other.name}`}
              aria-label="Message"
              enterKeyHint="send"
              maxLength={2000}
              onFocus={() => setTyping(true)}
              onBlur={keyboardDown}
              className="h-8 min-w-0 flex-1 border border-line bg-transparent px-2.5 text-[12px] md:text-[11px] text-heading outline-none placeholder:text-text/60 focus:border-heading"
            />
            <button
              type="submit"
              // keep the keyboard up when tapping Send, so the button doesn't jump away
              onPointerDown={(e) => e.preventDefault()}
              disabled={sending || !text.trim()}
              className="h-8 flex-none bg-accent px-3 text-[11px] font-semibold text-accent-text disabled:opacity-60"
            >
              Send
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
