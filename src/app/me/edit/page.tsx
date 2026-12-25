import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { getMyProfile, SIZE_FIELDS } from "@/lib/profile";
import { EditProfileForm } from "./EditProfileForm";

export const metadata: Metadata = { title: "Edit profile" };

export default function Page() {
  return (
    <AppShell>
      <div className="px-4 pt-3 md:mx-auto md:max-w-[560px] md:pt-8">
        <Link href="/me" className="text-[11px] font-medium text-text underline underline-offset-2">
          ‹ Back to profile
        </Link>
        <h1 className="mt-3 font-display text-[14px] text-heading">Edit profile</h1>
        <Suspense fallback={<div className="mt-4 h-[400px] bg-card/10" />}>
          <Form />
        </Suspense>
      </div>
    </AppShell>
  );
}

async function Form() {
  const me = await getMyProfile();
  if (!me) {
    return (
      <div className="pt-6">
        <p className="text-[12px] text-heading">Sign in to edit your profile.</p>
        <Link href="/login?next=/me/edit" className="mt-4 inline-flex h-9 items-center bg-accent px-4 text-[11px] font-semibold text-accent-text">
          Sign in
        </Link>
      </div>
    );
  }
  return (
    <EditProfileForm
      key={me.id} // someone else signs in on this phone: a fresh form
      userId={me.id}
      email={me.email}
      name={me.name}
      city={me.city}
      photo={me.photo}
      currency={me.currency}
      sizes={me.sizes}
      worlds={me.worlds}
      sizeFields={SIZE_FIELDS}
    />
  );
}
