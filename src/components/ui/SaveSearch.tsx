"use client";

import { useState } from "react";
import { useSignInFirst } from "@/lib/sign-in-first";
import { createClient } from "@/lib/supabase/client";

// Keeps a search on your Profile. Use key={query} so each search starts fresh.
export function SaveSearch({ query, className = "" }: { query: string; className?: string }) {
  const [state, setState] = useState<"idle" | "busy" | "saved" | "failed">("idle");
  const signInFirst = useSignInFirst();
  const text = query.trim().slice(0, 120);

  async function save() {
    if (!(await signInFirst(`/search?q=${encodeURIComponent(text)}`))) return;
    setState("busy");
    const supabase = createClient();
    const { data: already } = await supabase.from("saved_searches").select("id").eq("query", text).limit(1);
    if (already?.length) return setState("saved");
    const { error } = await supabase.from("saved_searches").insert({ query: text });
    setState(error ? "failed" : "saved");
  }

  if (!text) return null;
  return (
    <button
      type="button"
      onClick={save}
      disabled={state === "busy" || state === "saved"}
      className={`text-[11.5px] font-semibold text-heading underline underline-offset-2 disabled:no-underline ${className}`}
    >
      {state === "saved" ? "Search saved ✓" : state === "failed" ? "Couldn't save. Try again" : "Save search"}
    </button>
  );
}
