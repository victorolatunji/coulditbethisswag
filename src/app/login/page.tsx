import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

export default function Page() {
  return (
    <AppShell>
      <Suspense>
        <LoginForm />
      </Suspense>
    </AppShell>
  );
}
