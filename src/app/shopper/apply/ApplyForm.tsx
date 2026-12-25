"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CityField, hasCountry } from "@/app/request/CityField";
import { input, label } from "@/components/profile/form";
import { WorldPicker } from "@/components/profile/WorldPicker";
import { cityCountry, countryList } from "@/lib/cities";
import { NEW_SHOPPER_WORLDS } from "@/lib/shopper-levels";
import { createClient } from "@/lib/supabase/client";

const area = "mt-1 w-full border border-line bg-transparent px-2.5 py-2 text-[13px] normal-case text-heading outline-none placeholder:text-text/60 focus:border-heading";

// The application. The database checks all of it too (apply_to_shop).
// countries: where shoppers are open. Empty if it couldn't load: then only
// the database checks.
export function ApplyForm(p: { name: string; city: string; email: string; countries: string[] }) {
  const router = useRouter();
  const [name, setName] = useState(p.name);
  const [city, setCity] = useState(p.city);
  const [worlds, setWorlds] = useState<string[]>([]);
  const [sources, setSources] = useState("");
  const [experience, setExperience] = useState("");
  const [link, setLink] = useState("");
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // a finished city in a country we can't pay yet
  const code = hasCountry(city) ? cityCountry(city).slice(-2) : null;
  const closed = !!code && p.countries.length > 0 && !p.countries.includes(code);

  async function send() {
    const url = link.trim() && !/^https?:\/\//i.test(link.trim()) ? `https://${link.trim()}` : link.trim();
    if (!name.trim()) return setError("Add your name.");
    if (!hasCountry(city)) return setError("Pick your city from the list.");
    if (closed) return;
    if (!worlds.length) return setError("Pick at least one world.");
    if (!sources.trim()) return setError("Tell us where you source.");
    if (!experience.trim()) return setError("Tell us about your experience.");
    if (url && !/^https?:\/\/[^\s.]+\.\S+$/i.test(url)) return setError("Check your link, or leave it empty.");
    if (!adult) return setError("You need to be 18 or older.");
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("apply_to_shop", {
      p_name: name.trim(),
      p_city: cityCountry(city),
      p_worlds: worlds,
      p_sources: sources.trim(),
      p_experience: experience.trim(),
      p_link: url.replace(/^https?/i, (s) => s.toLowerCase()) || null,
      p_adult: adult,
    });
    setBusy(false);
    if (error) return setError(error.message);
    window.scrollTo(0, 0);
    router.refresh(); // shows "We're reviewing your application"
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) send();
      }}
      className="mt-5 space-y-3"
    >
      <p className="text-[11px] text-text">
        Signed in as <b className="break-all text-heading">{p.email}</b>
      </p>
      <label className={`${label} block`}>
        Name clients see
        <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" maxLength={60} className={`${input} mt-1 normal-case`} />
        <span className="mt-1 block text-[11px] font-normal normal-case text-text">A first name or nickname is fine.</span>
      </label>
      <div>
        <p className={label}>City you shop from</p>
        <div className="mt-1">
          <CityField className={input} defaultValue={p.city} onChange={setCity} title="City you shop from" />
        </div>
        {closed && (
          <p role="status" className="mt-1.5 text-[11px] text-heading">
            Shoppers aren&apos;t open in {countryList().find((c) => c.code === code)?.name ?? "that country"} yet. You can still use CouldItBeThis as a client.
          </p>
        )}
      </div>
      <div>
        <p className={`${label} pb-1.5`}>
          Worlds you know best (up to {NEW_SHOPPER_WORLDS})
        </p>
        <WorldPicker value={worlds} onChange={setWorlds} max={NEW_SHOPPER_WORLDS} />
      </div>
      <label className={`${label} block`}>
        Where you source
        <textarea rows={2} value={sources} onChange={(e) => setSources(e.target.value)} maxLength={300} placeholder="Stores, outlets, contacts, resale..." className={area} />
      </label>
      <label className={`${label} block`}>
        Your experience
        <textarea rows={3} value={experience} onChange={(e) => setExperience(e.target.value)} maxLength={600} placeholder="What you've found, and how you check it's real" className={area} />
      </label>
      <label className={`${label} block`}>
        Link to your work (optional)
        <input value={link} onChange={(e) => setLink(e.target.value)} type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" maxLength={190} placeholder="Instagram, shop or website" className={`${input} mt-1 normal-case`} />
      </label>
      <label className="flex min-h-8 cursor-pointer items-center gap-2.5 text-[12px] text-heading">
        <input type="checkbox" checked={adult} onChange={(e) => {
            setAdult(e.target.checked);
            setError("");
          }} className="size-4 accent-white" />
        I&apos;m 18 or older
      </label>
      {error && (
        <p role="alert" className="text-[11px] text-down">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy || closed} className="h-9 w-full bg-accent text-[12px] font-semibold text-accent-text disabled:opacity-60">
        {busy ? "Sending…" : "Send application"}
      </button>
    </form>
  );
}
