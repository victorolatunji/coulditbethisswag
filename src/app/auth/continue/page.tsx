import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { ContinueForm } from "./ContinueForm";

export const metadata: Metadata = { title: "One more tap", robots: { index: false } };

// Where the links in our emails open: one button to finish.
export default function Page() {
  return (
    <AppShell>
      <Suspense>
        <ContinueForm />
      </Suspense>
    </AppShell>
  );
}
