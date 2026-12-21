"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

// Apply to be vetted, once every box on the checklist is ticked
export function ApplyButton({ ready }: { ready: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function apply() {
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("apply_for_vetting");
    setBusy(false);
    if (error) return setError(error.message);
    router.refresh();
  }
  return (
    <>
      <button
        type="button"
        onClick={apply}
        disabled={!ready || busy}
        className="mt-3 h-10 w-full bg-card-accent text-[13px] font-semibold text-card-accent-text disabled:opacity-40"
      >
        {busy ? "One moment…" : "Apply to be vetted"}
      </button>
      {error && (
        <p role="alert" className="pt-1.5 text-[12px] text-card-down">
          {error}
        </p>
      )}
    </>
  );
}

// Appeal a strike, once
export function AppealForm({ flagId }: { flagId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function send() {
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("appeal_flag", { p_flag: flagId, p_text: text });
    setBusy(false);
    if (error) return setError(error.message);
    router.refresh();
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-1.5 h-8 border border-card-accent px-3 text-[12px] font-semibold text-card-heading">
        Appeal
      </button>
    );
  }
  return (
    <div className="mt-1.5">
      <textarea
        rows={2}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={500}
        placeholder="What happened?"
        className="w-full border border-card-muted/30 bg-transparent px-2.5 py-2 text-[16px] text-card-text outline-none focus:border-card-accent md:text-[13px]"
      />
      {error && (
        <p role="alert" className="text-[12px] text-card-down">
          {error}
        </p>
      )}
      <div className="mt-1 flex gap-2">
        <button type="button" onClick={send} disabled={busy} className="h-8 flex-1 bg-card-accent text-[12px] font-semibold text-card-accent-text disabled:opacity-60">
          {busy ? "Sending…" : "Send appeal"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="h-8 border border-card-accent px-3 text-[12px] font-semibold text-card-heading">
          Cancel
        </button>
      </div>
    </div>
  );
}
