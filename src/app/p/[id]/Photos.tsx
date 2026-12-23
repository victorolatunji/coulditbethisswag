"use client";

import { useRef, useState } from "react";
import { ItemPhoto } from "@/components/ui/ItemPhoto";

// An item's photos, straight on the page: swipe through them, or tap a
// small one below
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
          <li key={p} className="flex w-full flex-none snap-center justify-center py-5 md:py-8">
            <ItemPhoto src={p} px={384} alt={i ? `${name}, photo ${i + 1}` : name} className="pop h-[168px] w-[230px] md:h-[250px] md:w-[360px]" />
          </li>
        ))}
      </ul>
      {photos.length > 1 && (
        <div className="flex justify-center gap-4 pb-1">
          {photos.map((p, i) => (
            <button
              key={p}
              type="button"
              aria-label={`Photo ${i + 1}`}
              aria-current={i === at}
              onClick={() => rail.current?.scrollTo({ left: i * rail.current.clientWidth, behavior: "smooth" })}
              className={`border-b pb-1.5 transition-opacity ${i === at ? "border-heading" : "border-transparent opacity-50 hover:opacity-100"}`}
            >
              <ItemPhoto src={p} px={48} className="h-7 w-9" />
            </button>
          ))}
        </div>
      )}
    </>
  );
}
