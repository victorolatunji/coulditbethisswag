import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { RequestForm } from "./RequestForm";

export const metadata: Metadata = { title: "Request a piece" };

export default function Page() {
  return (
    <AppShell>
      <Suspense>
        <RequestForm />
      </Suspense>
    </AppShell>
  );
}
