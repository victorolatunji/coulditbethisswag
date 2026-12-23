"use client";

import { useEffectEvent, useLayoutEffect } from "react";

// Next keeps a page you leave in memory, exactly as it was, and shows it
// again when you come back. This runs `reset` as the page is left, so a
// "Sending…" button or an open box isn't still there on return.
export function useOnLeave(reset: () => void) {
  const run = useEffectEvent(reset);
  useLayoutEffect(() => () => run(), []);
}
