import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { LoginForm } from "@/app/login/LoginForm";

export const metadata: Metadata = { title: "Admin sign in" };

export default function Page() {
  return (
    <AppShell admin bare>
      <Suspense>
        <LoginForm admin />
      </Suspense>
    </AppShell>
  );
}
