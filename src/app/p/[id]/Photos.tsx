"use client";

import { useRef, useState } from "react";
import { ItemPhoto } from "@/components/ui/ItemPhoto";

// An item's photos: swipe through them. Small bars show where you are on a
// phone; on web, tap a small picture.
export function Photos({ photos, name }: { photos: string[]; name: string }) {
  const rail = useRef<HTMLUListElement>(null);
  const [at, setAt] = useState(0);
  const go = (i: number) => rail.current?.scrollTo({ left: i * rail.current.clientWidth, behavior: "smooth" });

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
            <ItemPhoto
              src={p}
              alt={i ? `${name}, photo ${i + 1}` : name}
              plate="bg-white dark:bg-plate"
              className="aspect-[6/5] w-full px-[19%] py-6 md:aspect-[3/2] lg:aspect-[2/1] lg:py-10"
            />
          </li>
        ))}
      </ul>
      {photos.length > 1 && (
        <>
          <div className="flex justify-center bg-white dark:bg-plate md:hidden">
            {photos.map((p, i) => (
              <button key={p} type="button" aria-label={`Photo ${i + 1}`} aria-current={i === at} onClick={() => go(i)} className="px-1 pb-3 pt-2">
                <span className={`block h-0.5 w-3.5 bg-cobalt ${i === at ? "" : "opacity-20"}`} />
              </button>
            ))}
          </div>
          <div className="hidden gap-1.5 pt-1.5 md:flex">
            {photos.map((p, i) => (
              <button
                key={p}
                type="button"
                aria-label={`Photo ${i + 1}`}
                aria-current={i === at}
                onClick={() => go(i)}
                className={`size-14 border-2 ${i === at ? "border-heading" : "border-transparent opacity-60"}`}
              >
                <ItemPhoto src={p} plate="bg-white dark:bg-plate" className="size-full p-1" />
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
