import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { LoginForm } from "@/app/login/LoginForm";

export const metadata: Metadata = { title: "Shopper sign in" };

export default function Page() {
  return (
    <AppShell shopper bare>
      <Suspense>
        <LoginForm shopper />
      </Suspense>
    </AppShell>
  );
}
