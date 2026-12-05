"use client";

import { useState } from "react";

const OPTIONS = [
  { id: "quotes", label: "Quotes and order updates", hint: "When a shopper quotes or ships" },
  { id: "drops", label: "Drops in my worlds", hint: "New and rare pieces you'd like" },
  { id: "messages", label: "Shopper messages" },
  { id: "news", label: "News and offers" },
];

// Sliding on/off switches, like a phone's settings. Saved to the account once sign-in exists.
export function NotificationToggles() {
  const [on, setOn] = useState<Record<string, boolean>>({ quotes: true, drops: true, messages: true, news: false });

  return (
    <ul className="grid grid-cols-2 gap-px bg-card-muted/15">
      {OPTIONS.map((o) => (
        <li key={o.id} className="flex flex-col justify-between gap-2 bg-card px-3.5 py-3">
          <span>
            <span className="block text-[12.5px] font-semibold leading-tight">{o.label}</span>
            {o.hint && <span className="text-[11px] leading-tight text-card-muted">{o.hint}</span>}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={on[o.id]}
            aria-label={o.label}
            onClick={() => setOn({ ...on, [o.id]: !on[o.id] })}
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
