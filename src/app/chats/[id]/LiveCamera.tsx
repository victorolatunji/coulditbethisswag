"use client";

import { useEffect, useRef, useState } from "react";
import { PIECE_SIZE } from "@/lib/photos";

// The camera inside the app: takes a photo there and then, with no way to
// pick an old one. If the camera is off or missing, the phone's own camera
// (or a file on a computer) still works, and our team sees it wasn't live.
export function LiveCamera({
  title,
  onPhoto,
  onFile,
  onClose,
}: {
  title: string;
  onPhoto: (photo: Blob) => void;
  onFile: (file: File) => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"starting" | "on" | "off">("starting");
  const [round, setRound] = useState(0); // goes up with "Try again"

  useEffect(() => {
    let stream: MediaStream | null = null;
    let gone = false;
    const stop = () => stream?.getTracks().forEach((t) => t.stop());
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera");
        const s = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } },
        });
        stream = s;
        if (gone || !video.current) return stop();
        // the phone can take the camera back (a call, the app minimized)
        s.getVideoTracks()[0]?.addEventListener("ended", () => !gone && setState("off"));
        video.current.srcObject = s;
        await video.current.play();
        if (!gone) setState("on");
      } catch {
        stop();
        if (!gone) setState("off");
      }
    })();
    return () => {
      gone = true;
      stop();
    };
  }, [round]);

  function snap() {
    const v = video.current;
    if (!v?.videoWidth) return;
    const scale = Math.min(1, PIECE_SIZE / Math.max(v.videoWidth, v.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    canvas.getContext("2d")?.drawImage(v, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((b) => (b ? onPhoto(b) : setState("off")), "image/jpeg", 0.85);
  }

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label={title}>
      <div className="flex items-center justify-between px-4 pb-2.5" style={{ paddingTop: "calc(10px + env(safe-area-inset-top, 0px))" }}>
        <p className="text-[11px] font-semibold">{title}</p>
        <button type="button" onClick={onClose} className="h-8 border border-white px-2.5 text-[11px] font-semibold">
          Close
        </button>
      </div>
      <div className="relative min-h-0 flex-1">
        <video ref={video} playsInline muted autoPlay className={`size-full object-contain ${state === "on" ? "" : "invisible"}`} />
        {state === "starting" && <p className="absolute inset-0 grid place-items-center text-[11px]">Opening the camera…</p>}
        {state === "off" && (
          <div className="absolute inset-0 mx-auto flex max-w-[300px] flex-col justify-center gap-2 px-4 text-center">
            <p className="text-[12px] font-semibold">The camera is off</p>
            <p className="pb-2 text-[11px] text-white/80">Allow the camera for this app in your phone or browser settings, then try again.</p>
            <button
              type="button"
              onClick={() => {
                setState("starting");
                setRound(round + 1);
              }}
              className="h-8 bg-white text-[11px] font-semibold text-cobalt"
            >
              Try again
            </button>
            <label className="flex h-8 cursor-pointer items-center justify-center border border-white text-[11px] font-semibold focus-within:outline focus-within:outline-2">
              Add it another way
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onFile(f);
                }}
              />
            </label>
            <p className="text-[10px] text-white/70">Our team will see it wasn&apos;t taken in the app.</p>
          </div>
        )}
      </div>
      <div className="grid place-items-center pt-3" style={{ paddingBottom: "calc(16px + env(safe-area-inset-bottom, 0px))" }}>
        <button
          type="button"
          onClick={snap}
          disabled={state !== "on"}
          aria-label="Take the photo"
          className="size-12 rounded-full border-4 border-white p-1 disabled:opacity-30"
        >
          <span className="block size-full rounded-full bg-white" />
        </button>
      </div>
    </div>
  );
}
