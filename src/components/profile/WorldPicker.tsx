"use client";

import { WORLDS } from "@/lib/catalog";

// tap the worlds you're into (or shop in); tap again to remove
export function WorldPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {WORLDS.map((w) => {
        const on = value.includes(w.id);
        return (
          <li key={w.id}>
            <button
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((x) => x !== w.id) : [...value, w.id])}
              className={
                on
                  ? "h-7 bg-accent px-3 text-[11px] font-bold text-accent-text"
                  : "h-7 border border-line px-3 text-[11px] font-medium text-text hover:text-heading"
              }
            >
              {w.label}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
