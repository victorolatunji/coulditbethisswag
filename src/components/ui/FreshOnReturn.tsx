"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const AWAY = 60_000;

// Phones freeze a home screen app when you leave it and show the same old
// page when you come back. After a minute away this loads the page's news
// again. Anything half typed stays, and so does your place on the page.
export function FreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    let left = document.visibilityState === "hidden" ? Date.now() : 0;
    const onChange = () => {
      if (document.visibilityState === "hidden") {
        left = Date.now();
        return;
      }
      if (left && Date.now() - left >= AWAY) router.refresh();
      left = 0;
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, [router]);
  return null;
}
