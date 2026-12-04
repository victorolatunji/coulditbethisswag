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
            className={`h-7 w-[52px] border text-[10.5px] font-bold uppercase ${on[o.id] ? "border-cobalt bg-cobalt text-white" : "border-card-muted/40 text-card-muted"}`}
          >
            {on[o.id] ? "On" : "Off"}
          </button>
        </li>
      ))}
    </ul>
  );
}
