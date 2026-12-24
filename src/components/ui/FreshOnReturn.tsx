"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { freshen, useComingBack, wakeLive, watchForms } from "@/lib/fresh";

const AWAY = 10_000;

// After a short time away this loads the page's news again. Anything half
// typed stays, and so does your place on the page.
export function FreshOnReturn() {
  const router = useRouter();
  useEffect(() => watchForms(), []);
  useComingBack((away) => {
    wakeLive();
    if (away >= AWAY) freshen(router.refresh);
  });
  return null;
}
