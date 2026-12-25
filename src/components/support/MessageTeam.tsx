"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { useBadges } from "@/lib/badges";
import { useSignInFirst } from "@/lib/sign-in-first";
import type { SupportSide } from "@/lib/support";
import { TeamChat } from "./TeamChat";

const HOME: Record<SupportSide, string> = { client: "/me", shopper: "/shopper/profile" };

// Profile's "Message our team" line. An alert or email about a reply comes to
// Profile with ?team on the end, which opens the chat by itself.
export function MessageTeam({ side, className = "" }: { side: SupportSide; className?: string }) {
  const [open, setOpen] = useState(false);
  const signInFirst = useSignInFirst();
  const counts = useBadges();
  const unread = counts[side === "client" ? "team" : "team_shop"] ?? 0;

  async function show() {
    if (await signInFirst(`${HOME[side]}?team`)) setOpen(true);
  }
  const arrive = useEffectEvent(() => {
    const url = new URL(location.href);
    if (!url.searchParams.has("team")) return;
    url.searchParams.delete("team");
    history.replaceState(history.state, "", url); // so going back doesn't open it again
    void show();
  });
  useEffect(() => {
    const t = setTimeout(() => arrive(), 0);
    return () => clearTimeout(t);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={show}
        className={`flex w-full items-center justify-between gap-3 bg-card px-4 py-3 text-left text-[11px] font-semibold text-card-heading ${className}`}
      >
        Message our team
        <span className="flex items-center gap-2">
          {unread > 0 && (
            <span aria-label={`${unread} new`} className="grid h-[17px] min-w-[17px] place-items-center rounded-full bg-[#E5262B] px-1 text-[10px] font-bold leading-none text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
          <span aria-hidden="true">›</span>
        </span>
      </button>
      {open && <TeamChat side={side} onClose={() => setOpen(false)} />}
    </>
  );
}
