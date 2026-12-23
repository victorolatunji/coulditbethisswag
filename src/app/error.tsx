"use client";

import { ErrorScreen } from "@/components/ui/ErrorScreen";

// Any page that breaks
export default function Error({ error }: { error: unknown }) {
  return <ErrorScreen error={error} />;
}
