"use client";

import { cityCountry } from "@/lib/cities";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PhotoPicker } from "@/components/profile/PhotoPicker";
import { WorldPicker } from "@/components/profile/WorldPicker";
import { input, label, section } from "@/components/profile/form";
import { CityField } from "@/app/request/CityField";
import { CURRENCIES } from "@/lib/catalog";
import { clearOldAvatars } from "@/lib/photos";
import { createClient } from "@/lib/supabase/client";

type Props = {
  userId: string;
  email: string;
  name: string;
  city: string;
  photo: string | null;
  currency: string;
  sizes: Record<string, string>;
  worlds: string[];
  sizeFields: readonly { id: string; label: string; placeholder: string }[];
};

// Edit profile for everyone: name, photo, city, currency, sizes, worlds.
export function EditProfileForm(p: Props) {
  const router = useRouter();
  const [name, setName] = useState(p.name);
  const [photo, setPhoto] = useState(p.photo);
  const [city, setCity] = useState(p.city);
  const [currency, setCurrency] = useState(p.currency);
  const [sizes, setSizes] = useState<Record<string, string>>(p.sizes);
  const [worlds, setWorlds] = useState<string[]>(p.worlds);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (!name.trim()) return setError("Add your name.");
    setBusy(true);
    setError("");
    const cleanSizes = Object.fromEntries(Object.entries(sizes).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim().slice(0, 30)]));
    const supabase = createClient();
    const { error } = await supabase
      .from("profiles")
      .update({ display_name: name.trim(), avatar_url: photo, city: cityCountry(city) || null, currency, sizes: cleanSizes, worlds })
      .eq("id", p.userId);
    if (error) {
      setBusy(false);
      // P0001: the database says why, like contact details in a name
      return setError(error.code === "P0001" ? error.message : "Couldn't save. Try again.");
    }
    if (photo !== p.photo) await clearOldAvatars(supabase, p.userId, photo);
    setBusy(false);
    router.push("/me");
    router.refresh();
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="mt-3 space-y-4"
    >
      <PhotoPicker userId={p.userId} photo={photo} name={name} onChange={setPhoto} onBusy={setUploading} />

      <div className="grid grid-cols-2 items-start gap-x-3 gap-y-3">
        <label className={`${label} block`}>
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="nickname" className={`${input} mt-1 normal-case`} />
          <span className="mt-1 block text-[10px] font-normal normal-case text-text/70">A nickname is fine. This is the name shoppers see.</span>
        </label>
        <div>
          <p className={label}>Email</p>
          <p className="mt-1 truncate text-[11px] leading-8 text-heading">{p.email}</p>
        </div>
        <div>
          <p className={label}>City</p>
          <div className="mt-1">
            <CityField className={input} defaultValue={p.city} onChange={setCity} />
          </div>
        </div>
        <label className={`${label} block`}>
          Currency
          <select value={currency} onChange={(e) => setCurrency(e.target.value)} className={`${input} mt-1 bg-bg`}>
            {CURRENCIES.map((c) => (
              <option key={c.code}>{c.code}</option>
            ))}
          </select>
        </label>
      </div>

      <div className={section}>
        <h2 className="text-[12px] font-semibold text-heading">My sizes</h2>
        <p className="pt-0.5 text-[11px] text-text">Shoppers see these on your requests.</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {p.sizeFields.map((f) => (
            <label key={f.id} className={label}>
              {f.label}
              <input
                value={sizes[f.id] ?? ""}
                onChange={(e) => setSizes({ ...sizes, [f.id]: e.target.value })}
                maxLength={30}
                placeholder={f.placeholder}
                className={`${input} mt-1 normal-case`}
              />
            </label>
          ))}
        </div>
      </div>

      <div className={section}>
        <h2 className="text-[12px] font-semibold text-heading">Worlds I&apos;m into</h2>
        <p className="pb-2 pt-0.5 text-[11px] text-text">We&apos;ll show you more from these.</p>
        <WorldPicker value={worlds} onChange={setWorlds} />
      </div>

      {error && (
        <p role="alert" className="text-[11px] text-down">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={busy || uploading} className="h-8 flex-1 bg-accent text-[11px] font-semibold text-accent-text disabled:opacity-60">
          {busy ? "Saving…" : "Save"}
        </button>
        <Link href="/me" className="grid h-8 place-items-center border border-heading px-5 text-[11px] font-semibold text-heading">
          Cancel
        </Link>
      </div>
    </form>
  );
}
