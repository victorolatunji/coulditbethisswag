"use client";

import { useId, useState } from "react";
import { matchCities } from "@/lib/cities";

// "Deliver to" with suggestions as you type: "tor" offers "Toronto, CA".
// Arrow keys move through the list, Enter picks, Escape closes.
export function CityField({ className }: { className: string }) {
  const listId = useId();
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const matches = open ? matchCities(value) : [];

  function pick(city: string) {
    setValue(city);
    setOpen(false);
  }

  return (
    <div className="relative">
      <input
        role="combobox"
        aria-label="Deliver to"
        aria-expanded={matches.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        value={value}
        placeholder="Start typing a city"
        onChange={(e) => {
          setValue(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (!matches.length) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => (a + 1) % matches.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => (a - 1 + matches.length) % matches.length);
          } else if (e.key === "Enter") {
            e.preventDefault();
            pick(matches[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        className={className}
      />
      {matches.length > 0 && (
        <ul id={listId} role="listbox" className="absolute inset-x-0 top-full z-30 border border-t-0 border-line bg-dock">
          {matches.map((city, i) => (
            <li
              key={city}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(city);
              }}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer px-3 py-2 text-[13px] ${i === active ? "bg-white text-cobalt" : "text-white"}`}
            >
              {city}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
