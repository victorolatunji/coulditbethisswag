import type { Metadata } from "next";
import { AppShell } from "@/components/ui/AppShell";
import { ResetPasswordForm } from "./ResetPasswordForm";

export const metadata: Metadata = { title: "New password" };

// Opened from the "reset your password" email: choose a new password.
export default function Page() {
  return (
    // no menus: it can be a client's or a shopper's password
    <AppShell bare>
      <ResetPasswordForm />
    </AppShell>
  );
}
