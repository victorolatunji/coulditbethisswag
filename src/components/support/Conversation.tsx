"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { QuestionMark } from "@/components/brand/Wordmark";
import { LocalTime } from "@/components/ui/LocalTime";
import { initials } from "@/lib/chats";
import { useComingBack } from "@/lib/fresh";
import { newId } from "@/lib/new-id";
import { PHOTO_MAX_MB, PIECE_SIZE, shrinkPhoto } from "@/lib/photos";
import { CASE_COLUMNS, teamName } from "@/lib/cases";
import { createClient } from "@/lib/supabase/client";
import { MESSAGE_COLUMNS, type SupportMessage, type SupportSide } from "@/lib/support";

// The parts of a chat with our team that both ends share: the live messages,
// how they look, and the box to write in.

// what came with the page, plus what arrives live, once each, oldest first
// `table`: a case has its own messages (see lib/cases)
export function useMessages(chatId: string | null, loaded: SupportMessage[], table: "support_messages" | "case_messages" = "support_messages") {
  const supabase = useMemo(() => createClient(), []);
  const [live, setLive] = useState<SupportMessage[]>([]);
  const messages = useMemo(() => {
    const byId = new Map([...loaded, ...live].map((m) => [m.id, m]));
    return [...byId.values()].sort((a, b) => a.id - b.id);
  }, [loaded, live]);
  const add = useCallback(
    (rows: SupportMessage[]) =>
      setLive((prev) => {
        const fresh = rows.filter((r) => !prev.some((m) => m.id === r.id));
        return fresh.length ? [...prev, ...fresh] : prev;
      }),
    [],
  );

  // new ones, also those sent while the phone had the app frozen or offline
  const catchUp = useCallback(async () => {
    if (!chatId) return;
    const { data } = await supabase.from(table).select(table === "case_messages" ? CASE_COLUMNS : MESSAGE_COLUMNS).eq("chat_id", chatId).order("id", { ascending: false }).limit(50);
    add((data ?? []) as unknown as SupportMessage[]);
  }, [supabase, chatId, add, table]);
  useComingBack(() => void catchUp());

  useEffect(() => {
    if (!chatId) return;
    const channel = supabase
      .channel(`${table}:${chatId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table, filter: `chat_id=eq.${chatId}` }, () => void catchUp())
      .subscribe((status) => status === "SUBSCRIBED" && void catchUp());
    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, chatId, catchUp, table]);

  return { messages, add };
}

// the other end's box: a thin edge, and in dark mode darker than the card behind it
export const BUBBLE = "border border-card-muted/20 bg-surface text-surface-text dark:border-card-muted/35 dark:bg-deep-ink";

// someone's round photo, or their initials
export function Face({ name, photo, className }: { name: string; photo: string | null; className: string }) {
  return (
    <span aria-hidden="true" className={`grid flex-none place-items-center overflow-hidden rounded-full border border-white/25 bg-cobalt font-bold text-white ${className}`}>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt="" className="size-full object-cover" />
      ) : (
        initials(name)
      )}
    </span>
  );
}

// `them`: our team is reading, and this is the person. Without it the person
// is reading, and our team is CouldItBeThis, with the ? of their app (`side`).
export function Messages({
  messages,
  titles,
  them,
  side,
}: {
  messages: SupportMessage[];
  titles: Record<string, string>;
  them?: { name: string; photo: string | null };
  side?: SupportSide;
}) {
  return (
    <ol className="space-y-1.5">
      {messages.map((m, i) => {
        const prev = messages[i - 1];
        // which deal, when it isn't the same as their message before
        const before = messages.slice(0, i).findLast((x) => !x.from_team);
        const about = m.deal_id && before?.deal_id !== m.deal_id ? titles[m.deal_id] : undefined;
        const time = <LocalTime iso={m.created_at} />;
        if (m.kind === "system") {
          return (
            <li key={m.id} className="py-1 text-center text-[10px] text-card-muted">
              {about && `${about}: `}
              {m.body} {time}
            </li>
          );
        }
        const mine = m.from_team === !!them;
        const first = !prev || prev.kind === "system" || prev.from_team !== m.from_team || (m.from_team && !them && prev.name !== m.name);
        const tag = [about, m.topic].filter(Boolean).join(" · ");
        return (
          <li key={m.id} className={`relative flex flex-col ${mine ? "items-end" : "items-start pl-[30px]"} ${first && i > 0 ? "pt-1.5" : ""}`}>
            {/* once, at the start of each run of their messages */}
            {first && !mine && (
              <span className="absolute left-0">
                {them ? (
                  <Face name={them.name} photo={them.photo} className="size-6 text-[9px]" />
                ) : (
                  <span aria-hidden="true" className={`grid size-6 place-items-center rounded-full border ${side === "shopper" ? "border-cobalt/25 bg-white text-cobalt" : "border-white/25 bg-cobalt text-white"}`}>
                    <QuestionMark size={13} />
                  </span>
                )}
              </span>
            )}
            {first && !mine && <span className="pb-0.5 text-[10px] font-semibold text-card-muted">{them?.name ?? (m.name ? teamName(m.name) : "CouldItBeThis")}</span>}
            {tag && <span className="max-w-[85%] truncate pb-0.5 text-[10px] text-card-muted">{tag}</span>}
            <div className={`max-w-[85%] px-2.5 py-1.5 text-[11px] leading-snug ${mine ? "bg-card-accent text-card-accent-text" : BUBBLE}`}>
              {m.photos.length > 0 && <Photos paths={m.photos} />}
              <p className="whitespace-pre-wrap break-words">
                {m.body}
                <span className="float-right ml-2.5 pt-0.5 text-[10px] leading-[14px] opacity-60">{time}</span>
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// private photos: each needs a link that runs out
function Photos({ paths }: { paths: string[] }) {
  const [urls, setUrls] = useState<(string | undefined)[]>([]);
  const key = paths.join("|");
  useEffect(() => {
    let on = true;
    createClient()
      .storage.from("support-photos")
      .createSignedUrls(key.split("|"), 3600)
      .then(({ data }) => {
        if (on && data) setUrls(data.map((d) => d.signedUrl || undefined));
      });
    return () => {
      on = false;
    };
  }, [key]);
  return (
    <span className="mb-1 flex flex-wrap gap-1">
      {paths.map((p, i) => (
        <a key={p} href={urls[i]} target="_blank" rel="noreferrer" aria-label="Open photo" className="block size-16 overflow-hidden bg-black/10">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {urls[i] && <img src={urls[i]} alt="" className="size-full object-cover" />}
        </a>
      ))}
    </span>
  );
}

const MAX_PHOTOS = 5;

// The box to write in, with photos. `send` gives back what went wrong, or null.
export function Composer({
  folder,
  placeholder,
  focus,
  send,
}: {
  folder: string; // the person's id: whose private folder the photos go to
  placeholder: string;
  focus?: boolean;
  send: (body: string, photos: string[]) => Promise<string | null>;
}) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<{ file: File; url: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);

  // free the previews when it closes
  const kept = useRef(files);
  useEffect(() => {
    kept.current = files;
  }, [files]);
  useEffect(() => () => kept.current.forEach((f) => URL.revokeObjectURL(f.url)), []);

  // grows with the text, up to about five lines
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    // in a tab that isn't showing there's nothing to measure: one line, as styled
    el.style.height = el.scrollHeight ? `${Math.min(el.scrollHeight + 2, 104)}px` : "";
  }, [text]);

  useEffect(() => {
    if (focus) box.current?.focus();
  }, [focus]);

  function pick(list: FileList | null) {
    setError("");
    const next = [...files];
    for (const file of Array.from(list ?? [])) {
      if (next.length >= MAX_PHOTOS) {
        setError(`Up to ${MAX_PHOTOS} photos.`);
        break;
      }
      if (!file.type.startsWith("image/")) setError("Pick a photo.");
      else if (file.size > PHOTO_MAX_MB * 1024 * 1024) setError(`Each photo must be under ${PHOTO_MAX_MB} MB.`);
      else next.push({ file, url: URL.createObjectURL(file) });
    }
    setFiles(next);
  }

  // what went wrong, or null
  async function deliver(body: string) {
    const storage = createClient().storage.from("support-photos");
    const paths: string[] = [];
    for (const { file } of files) {
      // always made smaller first, so storage doesn't fill up
      const small = await shrinkPhoto(file, PIECE_SIZE).catch(() => null);
      if (!small) return "That photo can't be opened here. Try a JPG or a screenshot.";
      const path = `${folder}/${newId()}.jpg`;
      const { error } = await storage.upload(path, small, { contentType: "image/jpeg" });
      if (error) return "A photo didn't upload. Check your connection and try again.";
      paths.push(path);
    }
    return send(body, paths);
  }

  async function go() {
    const body = text.trim();
    if (busy || (!body && !files.length)) return;
    setBusy(true);
    setError("");
    const problem = await deliver(body).catch(() => "Couldn't send. Check your connection and try again.");
    setBusy(false);
    if (problem) return setError(problem);
    files.forEach((f) => URL.revokeObjectURL(f.url));
    setFiles([]);
    setText((now) => (now.trim() === body ? "" : now)); // typed while it was sending: stays
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void go();
      }}
    >
      {error && (
        <p role="alert" className="pb-2 text-[11px] text-card-down">
          {error}
        </p>
      )}
      {files.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pb-2">
          {files.map((f, i) => (
            <span key={f.url} className="relative block size-12 overflow-hidden bg-card-muted/15">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={f.url} alt="" className="size-full object-cover" />
              <button
                type="button"
                aria-label="Remove photo"
                disabled={busy}
                onClick={() => {
                  URL.revokeObjectURL(f.url);
                  setFiles(files.filter((_, j) => j !== i));
                }}
                className="absolute right-0 top-0 grid size-5 place-items-center bg-black/70 text-[11px] text-white"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="flex items-end gap-1.5">
        <label className="grid size-8 flex-none cursor-pointer place-items-center border border-card-muted/30 text-[14px] text-card-muted">
          +
          <input
            type="file"
            accept="image/*"
            multiple
            disabled={busy}
            className="sr-only"
            aria-label="Add photos"
            onChange={(e) => {
              pick(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
        <textarea
          ref={box}
          rows={1}
          value={text}
          maxLength={2000}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // computers: Enter sends, Shift + Enter is a new line
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) {
              e.preventDefault();
              void go();
            }
          }}
          placeholder={placeholder}
          aria-label="Message"
          className="h-8 min-w-0 flex-1 resize-none border border-card-muted/30 bg-transparent px-2.5 py-1.5 text-[12px] leading-[18px] outline-none placeholder:text-card-muted focus:border-card-accent"
        />
        <button
          type="submit"
          // keeps the phone keyboard up
          onPointerDown={(e) => e.preventDefault()}
          disabled={busy || (!text.trim() && !files.length)}
          className="h-8 flex-none bg-card-accent px-3 text-[11px] font-semibold text-card-accent-text disabled:opacity-60"
        >
          {busy ? "Sending" : "Send"}
        </button>
      </div>
    </form>
  );
}

// the database's own words when it says no, otherwise the usual line
export const sendProblem = (error: { code?: string; message: string }) =>
  error.code === "P0001" ? error.message : "Couldn't send. Check your connection and try again.";
