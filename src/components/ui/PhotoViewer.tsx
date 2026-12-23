"use client";

import { useEffect, useState } from "react";

// A grid of photos; tapping one opens it big in a pop-up, inside the app.
// Close with ✕, a tap outside the photo, or Esc. Arrows step through.
export function PhotoViewer({ photos, alt, className }: { photos: string[]; alt: string; className?: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const step = (d: number) => setOpen((i) => (i === null ? null : (i + d + photos.length) % photos.length));

  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <>
      <div className={className}>
        {photos.map((p, i) => (
          <button key={p} type="button" onClick={() => setOpen(i)} aria-label={`Open photo ${i + 1}`} className="block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p} alt={alt} loading="lazy" className="aspect-square w-full object-cover" />
          </button>
        ))}
      </div>

      {open !== null && (
        <div role="dialog" aria-modal="true" aria-label={alt} onClick={() => setOpen(null)} className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photos[open]} alt={alt} onClick={(e) => e.stopPropagation()} className="max-h-[85dvh] max-w-full object-contain" />
          <button type="button" onClick={() => setOpen(null)} aria-label="Close" className="absolute right-3 top-3 grid size-9 place-items-center text-[20px] text-white" style={{ marginTop: "env(safe-area-inset-top, 0px)" }}>
            ✕
          </button>
          {photos.length > 1 && (
            <>
              <button type="button" onClick={(e) => (e.stopPropagation(), step(-1))} aria-label="Previous photo" className="absolute left-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center text-[26px] text-white">
                ‹
              </button>
              <button type="button" onClick={(e) => (e.stopPropagation(), step(1))} aria-label="Next photo" className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center text-[26px] text-white">
                ›
              </button>
              <p className="absolute bottom-4 left-0 right-0 text-center text-[11px] text-white/70" style={{ marginBottom: "env(safe-area-inset-bottom, 0px)" }}>
                {open + 1} of {photos.length}
              </p>
            </>
          )}
        </div>
      )}
    </>
  );
}
