"use client";

import { useState } from "react";
import type { MainSide } from "@/lib/home-screen";
import type { NotifySettings } from "@/lib/profile";
import { useSignInFirst } from "@/lib/sign-in-first";
import { createClient } from "@/lib/supabase/client";

const OPTIONS: Record<MainSide, { id: keyof NotifySettings; label: string }[]> = {
  client: [
    { id: "quotes", label: "Quotes and orders" },
    { id: "drops", label: "Drops in my worlds" },
    { id: "messages", label: "Shopper messages" },
    { id: "news", label: "News and offers" },
  ],
  shopper: [
    { id: "requests", label: "New requests" },
    { id: "deals", label: "Messages and deals" },
    { id: "shopper_news", label: "News and offers" },
  ],
};

// Sliding on/off switches, like a phone's settings: which alerts this person
// wants. Saved to the account, so they count on every device.
export function NotificationToggles({ side, settings }: { side: MainSide; settings: NotifySettings }) {
  const [on, setOn] = useState(settings);
  const signInFirst = useSignInFirst();

  async function flip(id: keyof NotifySettings) {
    if (!(await signInFirst("/me"))) return;
    const next = !on[id];
    setOn((o) => ({ ...o, [id]: next }));
    const supabase = createClient();
    const { data } = await supabase.auth.getSession();
    const { error } = await supabase.from("notify_settings").upsert({ user_id: data.session?.user.id, [id]: next });
    if (error) setOn((o) => ({ ...o, [id]: !next })); // not saved: show it as it really is
  }

  return (
    <ul className="grid grid-cols-2 gap-px bg-card-muted/15">
      {OPTIONS[side].map((o) => (
        <li key={o.id} className="flex flex-col justify-between gap-2 bg-card px-3.5 py-3 last:odd:col-span-2">
          <span className="block text-[12px] font-semibold leading-tight">{o.label}</span>
          <button
            type="button"
            role="switch"
            aria-checked={on[o.id]}
            aria-label={o.label}
            onClick={() => flip(o.id)}
            className={`relative h-[30px] w-[50px] flex-none self-start rounded-full transition-colors duration-200 ${on[o.id] ? "bg-card-accent" : "bg-card-muted/30"}`}
          >
            <span
              aria-hidden="true"
              className={`absolute top-[3px] left-[3px] size-6 rounded-full shadow-[0_2px_4px_rgba(0,0,0,0.25)] transition-transform duration-200 ease-out ${on[o.id] ? "translate-x-5 bg-card-accent-text" : "bg-white"}`}
            />
          </button>
        </li>
      ))}
    </ul>
  );
}
