"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

// One list: add a word, or take one off with its x.
export function Words({ level, words }: { level: string; words: string[] }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function add() {
    if (text.trim().length < 2) return setError("Type a word first.");
    setBusy(true);
    setError("");
    const { error } = await createClient().from("item_words").insert({ phrase: text, level });
    setBusy(false);
    if (error) {
      // 23505: on a list already. 23514: nothing left once signs are taken out, or too long
      return setError(error.code === "23505" ? "That's already on one of the lists." : error.code === "23514" ? "Use 2 to 60 letters or numbers." : "Couldn't add it. Try again.");
    }
    setText("");
    router.refresh();
  }

  async function remove(word: string) {
    if (!confirm(`Take "${word}" off the list?`)) return;
    setBusy(true);
    setError("");
    const { error } = await createClient().from("item_words").delete().eq("phrase", word);
    setBusy(false);
    if (error) return setError("Couldn't remove it. Try again.");
    router.refresh();
  }

  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
        className="mt-3 flex gap-2"
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={60}
          aria-label="Word or phrase"
          placeholder="Word or phrase"
          className="h-8 min-w-0 flex-1 border border-line bg-transparent px-2.5 text-[12px] text-heading outline-none placeholder:text-text/60 focus:border-heading md:text-[11px]"
        />
        <button type="submit" disabled={busy} className="h-8 flex-none bg-accent px-3 text-[11px] font-semibold text-accent-text disabled:opacity-60">
          Add
        </button>
      </form>
      {error && (
        <p role="alert" className="pt-1.5 text-[11px] text-down">
          {error}
        </p>
      )}
      <ul className="mt-3 flex flex-wrap gap-1.5">
        {words.map((w) => (
          <li key={w} className="flex h-7 items-center border border-line pl-2.5 text-[11px] text-heading">
            {w}
            <button type="button" disabled={busy} onClick={() => remove(w)} aria-label={`Remove ${w}`} className="grid h-7 w-7 place-items-center text-text">
              <svg aria-hidden="true" viewBox="0 0 12 12" className="size-2" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M1 1l10 10M11 1L1 11" />
              </svg>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
