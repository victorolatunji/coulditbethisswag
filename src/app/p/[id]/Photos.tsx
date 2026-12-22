"use client";

import { useRef, useState } from "react";
import { ItemPhoto } from "@/components/ui/ItemPhoto";

// An item's photos: swipe through them, or tap a small one
export function Photos({ photos, name }: { photos: string[]; name: string }) {
  const rail = useRef<HTMLUListElement>(null);
  const [at, setAt] = useState(0);

  return (
    <>
      <ul
        ref={rail}
        aria-label="Photos"
        onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
        className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto"
      >
        {photos.map((p, i) => (
          <li key={p} className="w-full flex-none snap-center">
            <ItemPhoto src={p} alt={i ? `${name}, photo ${i + 1}` : name} className="aspect-square w-full" />
          </li>
        ))}
      </ul>
      {photos.length > 1 && (
        <div className="flex gap-1.5 pt-1.5">
          {photos.map((p, i) => (
            <button
              key={p}
              type="button"
              aria-label={`Photo ${i + 1}`}
              aria-current={i === at}
              onClick={() => rail.current?.scrollTo({ left: i * rail.current.clientWidth, behavior: "smooth" })}
              className={`size-12 border-2 md:size-14 ${i === at ? "border-heading" : "border-transparent opacity-60"}`}
            >
              <ItemPhoto src={p} className="size-full" />
            </button>
          ))}
        </div>
      )}
    </>
  );
}
