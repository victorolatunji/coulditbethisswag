"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ShopperAvatar } from "@/components/ui/ShopperCard";
import { DEAL_STAGES, type ChatMessage, type DealChat } from "@/lib/chats";
import type { Shopper } from "@/lib/sample-data";

// The chat itself: the deal pinned at the top, staying in view while you
// scroll (fold it open for details),
// messages, and the send box fixed at the bottom. Messages you send stay
// on this screen for now; live chat comes with the database.
export function ChatRoom({ chat, shopper }: { chat: DealChat; shopper: Shopper }) {
  const [messages, setMessages] = useState<ChatMessage[]>(chat.messages);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  function send() {
    const t = text.trim();
    if (!t) return;
    setMessages([...messages, { from: "me", text: t, time: "Now" }]);
    setText("");
  }

  return (
    <div className="md:mx-auto md:max-w-[720px] md:pt-6">
      {/* who and what: back, shopper, deal name */}
      <div className="flex items-center gap-3 px-4 pt-2">
        <Link href="/orders" aria-label="Back to Orders" className="grid size-8 flex-none place-items-center text-[20px] text-heading">
          ‹
        </Link>
        <ShopperAvatar shopper={shopper} size={36} className="bg-white text-cobalt" />
        <div className="min-w-0">
          <h1 className="truncate text-[14.5px] font-semibold leading-tight text-heading">{chat.title}</h1>
          <p className="text-[11.5px] text-text">
            with {shopper.name}, {shopper.city}
          </p>
        </div>
      </div>

      {/* the pinned deal */}
      <section
        className="sticky z-30 mx-4 mt-3 bg-card text-card-text shadow-[0_8px_20px_rgba(0,0,0,0.25)] top-[calc(52px+env(safe-area-inset-top,0px))] md:top-[72px]"
      >
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left"
        >
          <span className="text-[10.5px] font-bold uppercase text-card-muted">Pinned deal</span>
          <span className="text-[11.5px] font-medium text-card-heading">{open ? "Hide" : "Details"}</span>
        </button>
        {/* progress */}
        <ol className="grid grid-cols-5 gap-px border-t border-card-muted/15 bg-card-muted/15 text-center">
          {DEAL_STAGES.map((s, i) => (
            <li
              key={s}
              className={`py-1.5 text-[10px] font-semibold uppercase ${i <= chat.stage ? "bg-cobalt text-white" : "bg-card text-card-muted"}`}
            >
              {s}
            </li>
          ))}
        </ol>
        {open && (
          <dl className="grid grid-cols-2 gap-px border-t border-card-muted/15 bg-card-muted/15">
            {chat.details.map((d) => (
              <div key={d.label} className="bg-card px-3.5 py-2 odd:last:col-span-2">
                <dt className="text-[10px] uppercase text-card-muted">{d.label}</dt>
                <dd className="text-[12.5px] font-semibold">{d.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      {/* messages */}
      <ol className="space-y-2 px-4 pb-24 pt-4 md:pb-28">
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
      <div ref={endRef} />

      {/* send box: fixed at the bottom (the phone menu is hidden in chats) */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg px-3 pt-2.5 md:left-1/2 md:max-w-[720px] md:-translate-x-1/2 md:px-4"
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
            className="h-10 min-w-0 flex-1 border border-line bg-transparent px-3 text-[13px] text-heading outline-none placeholder:text-text/60 focus:border-heading"
          />
          <button type="submit" className="h-10 flex-none bg-accent px-4 text-[13px] font-semibold text-accent-text">
            Send
          </button>
        </div>
      </form>
    </div>
  );
}
