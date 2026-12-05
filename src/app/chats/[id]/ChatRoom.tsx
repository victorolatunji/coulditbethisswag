"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ShopperAvatar } from "@/components/ui/ShopperCard";
import { DEAL_STAGES, type ChatMessage, type DealChat } from "@/lib/chats";
import type { Shopper } from "@/lib/sample-data";

// The chat itself, laid out in three stacked parts so nothing overlaps:
// the deal (who, what, progress) at the top, the messages scrolling in
// their own space in the middle, and the send box at the bottom. On a
// phone it fits the part of the screen the keyboard leaves free. Messages
// you send stay on this screen for now; live chat comes with the database.
export function ChatRoom({ chat, shopper }: { chat: DealChat; shopper: Shopper }) {
  const [messages, setMessages] = useState<ChatMessage[]>(chat.messages);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // newest message in view
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, box]);

  // phone: follow the visible screen, so the send box sits on the keyboard
  useEffect(() => {
    const vv = window.visualViewport;
    const mq = window.matchMedia("(min-width: 768px)");
    const fit = () => setBox(vv && !mq.matches ? { top: vv.offsetTop, height: vv.height } : null);
    fit();
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    mq.addEventListener("change", fit);
    return () => {
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
      mq.removeEventListener("change", fit);
    };
  }, []);

  function send() {
    const t = text.trim();
    if (!t) return;
    setMessages([...messages, { from: "me", text: t, time: "Now" }]);
    setText("");
  }

  const stageName = DEAL_STAGES[chat.stage];

  return (
    <div
      className="fixed inset-x-0 top-0 bottom-0 z-30 flex flex-col bg-bg md:static md:bottom-auto md:z-auto md:mx-auto md:h-[calc(100dvh-65px)] md:max-w-[720px]"
      style={box ? { top: box.top, height: box.height } : undefined}
    >
      {/* top: who and what, then the deal */}
      <div className="flex-none border-b border-line px-4 pb-3 pt-[calc(8px+env(safe-area-inset-top,0px))] md:pt-5">
        <div className="flex items-center gap-3">
          <Link href="/orders" aria-label="Back to Orders" className="-ml-2 grid size-8 flex-none place-items-center text-[22px] text-heading">
            ‹
          </Link>
          <ShopperAvatar shopper={shopper} size={36} className="bg-white text-cobalt" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[14.5px] font-semibold leading-tight text-heading">{chat.title}</h1>
            <p className="truncate text-[11.5px] text-text">
              with {shopper.name}, {shopper.city}
            </p>
          </div>
        </div>

        {/* the pinned deal: one slim line, tap for details */}
        <div className="mt-3 bg-card text-card-text">
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            className="flex w-full items-center gap-3 px-3 py-2 text-left"
          >
            <span className="flex-none text-[10px] font-bold uppercase text-card-muted">Deal</span>
            <span className="min-w-0 flex-1 truncate text-[12px] font-semibold">
              {stageName} · step {chat.stage + 1} of {DEAL_STAGES.length}
            </span>
            <span className="flex-none text-[11.5px] font-medium text-card-heading">{open ? "Hide" : "Details"}</span>
          </button>
          {/* progress */}
          <div className="grid grid-cols-5 gap-0.5 px-3 pb-2" aria-hidden="true">
            {DEAL_STAGES.map((s, i) => (
              <span key={s} className={`h-1 ${i <= chat.stage ? "bg-card-accent" : "bg-card-muted/25"}`} />
            ))}
          </div>
          {open && (
            <>
              <ol className="grid grid-cols-5 border-t border-card-muted/15 text-center">
                {DEAL_STAGES.map((s, i) => (
                  <li key={s} className={`py-1.5 text-[9.5px] font-semibold uppercase ${i <= chat.stage ? "text-card-heading" : "text-card-muted/70"}`}>
                    {s}
                  </li>
                ))}
              </ol>
              <dl className="grid grid-cols-2 gap-px border-t border-card-muted/15 bg-card-muted/15">
                {chat.details.map((d) => (
                  <div key={d.label} className="bg-card px-3 py-2 odd:last:col-span-2">
                    <dt className="text-[10px] uppercase text-card-muted">{d.label}</dt>
                    <dd className="text-[12.5px] font-semibold">{d.value}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </div>
      </div>

      {/* middle: the messages, scrolling on their own */}
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <ol className="space-y-2 px-4 py-4">
          {messages.map((m, i) =>
            m.from === "system" ? (
              <li key={i} className="py-1 text-center text-[11px] text-text/80">
                {m.text} <span className="text-text/50">· {m.time}</span>
              </li>
            ) : (
              <li key={i} className={`flex ${m.from === "me" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[80%] px-3 py-2 text-[13px] leading-snug ${m.from === "me" ? "bg-white text-cobalt" : "bg-dock text-white"}`}
                >
                  {m.text}
                  <span className={`block pt-0.5 text-right text-[10px] ${m.from === "me" ? "text-cobalt/60" : "text-white/50"}`}>
                    {m.time}
                  </span>
                </div>
              </li>
            ),
          )}
          <li className="pt-2 text-center text-[10.5px] text-text/60">
            This chat closes and clears when the deal is finished, cancelled or refunded.
          </li>
        </ol>
      </div>

      {/* bottom: send box */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        className="flex-none border-t border-line px-3 pt-2.5 md:px-4"
        style={{ paddingBottom: "calc(10px + env(safe-area-inset-bottom, 0px))" }}
      >
        <div className="flex items-center gap-2">
          <label className="grid size-10 flex-none cursor-pointer place-items-center border border-line text-[18px] text-heading">
            +
            <input type="file" accept="image/*" className="sr-only" aria-label="Add a photo" />
          </label>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`Message ${shopper.name}`}
            aria-label="Message"
            enterKeyHint="send"
            className="h-10 min-w-0 flex-1 border border-line bg-transparent px-3 text-[16px] text-heading outline-none placeholder:text-text/60 focus:border-heading"
          />
          <button type="submit" className="h-10 flex-none bg-accent px-4 text-[13px] font-semibold text-accent-text">
            Send
          </button>
        </div>
      </form>
    </div>
  );
}
