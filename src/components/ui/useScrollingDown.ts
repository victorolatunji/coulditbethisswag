"use client";

import { useEffect, useState } from "react";

// True while the person is scrolling down the page (past the first 80px),
// false as soon as they scroll back up or return to the top.
export function useScrollingDown() {
  const [down, setDown] = useState(false);

  useEffect(() => {
    let lastY = window.scrollY;
    function onScroll() {
      const y = window.scrollY;
      if (Math.abs(y - lastY) < 8) return;
      setDown(y > lastY && y > 80);
      lastY = y;
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return down;
}
