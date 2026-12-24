"use client";

import { ErrorScreen } from "@/components/ui/ErrorScreen";

// An admin page that breaks
export default function Error({ error }: { error: unknown }) {
  return <ErrorScreen error={error} home="/admin" />;
}
