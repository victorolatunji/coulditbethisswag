"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// Moves to another address once the page shows (a redirect can't be sent
// after the page has started streaming).
export function GoTo({ href }: { href: string }) {
  const router = useRouter();
  useEffect(() => router.replace(href), [router, href]);
  return null;
}
