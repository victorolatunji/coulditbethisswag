"use client";

import { useEffect, useState } from "react";

// A chat that fills the phone's visible screen, so the box to write in sits on
// the keyboard. `keyboardDown` puts the page back where it belongs once the
// keyboard closes. On web it does nothing (no box).
export function useFit() {
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    const mq = window.matchMedia("(min-width: 768px)");
    const fit = () => setBox(vv && !mq.matches ? { top: vv.offsetTop, height: vv.height } : null);
    fit();
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    mq.addEventListener("change", fit);
    // the page behind the chat never scrolls: iPhones can leave it shifted
    // after the keyboard closes (the big empty space)
    const root = document.documentElement;
    const before = root.style.overflow;
    if (!mq.matches) root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before;
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
      mq.removeEventListener("change", fit);
    };
  }, []);

  function keyboardDown() {
    setTimeout(() => {
      window.scrollTo(0, 0);
      const vv = window.visualViewport;
      if (vv && !window.matchMedia("(min-width: 768px)").matches) setBox({ top: vv.offsetTop, height: vv.height });
    }, 120);
  }
  return { box, keyboardDown };
}
