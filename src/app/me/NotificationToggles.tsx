"use client";

import { useState } from "react";

const OPTIONS = [
  { id: "quotes", label: "Quotes and order updates", hint: "When a shopper quotes or ships" },
  { id: "drops", label: "Drops in my worlds", hint: "New and rare pieces you'd like" },
  { id: "messages", label: "Shopper messages" },
  { id: "news", label: "News and offers" },
];

// On/off switches. Saved to the account once sign-in exists.
export function NotificationToggles() {
  const [on, setOn] = useState<Record<string, boolean>>({ quotes: true, drops: true, messages: true, news: false });

  return (
    <ul>
      {OPTIONS.map((o) => (
        <li key={o.id} className="flex items-center justify-between gap-3 border-t border-card-muted/15 px-4 py-3 first:border-t-0">
          <span>
            <span className="block text-[13px] font-medium">{o.label}</span>
            {o.hint && <span className="text-[11px] text-card-muted">{o.hint}</span>}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={on[o.id]}
            aria-label={o.label}
            onClick={() => setOn({ ...on, [o.id]: !on[o.id] })}
            className={`relative h-6 w-10 flex-none rounded-full transition-colors ${on[o.id] ? "bg-cobalt" : "bg-card-muted/30"}`}
          >
            <span
              className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-[left] ${on[o.id] ? "left-[18px]" : "left-0.5"}`}
            />
          </button>
        </li>
      ))}
    </ul>
  );
}
