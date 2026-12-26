"use client";

import { cityCountry } from "@/lib/cities";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PhotoPicker } from "@/components/profile/PhotoPicker";
import { PortfolioPicker } from "@/components/profile/PortfolioPicker";
import { WorldPicker } from "@/components/profile/WorldPicker";
import { input, label, section } from "@/components/profile/form";
import { CityField } from "@/app/request/CityField";
import { clearOldAvatars } from "@/lib/photos";
import { createClient } from "@/lib/supabase/client";
import { NEW_SHOPPER_WORLDS, VETTED_SHOPPER_WORLDS } from "@/lib/shopper-levels";

const REPLY_TIMES = ["Within an hour", "Within a few hours", "Within a day"];

type Props = {
  userId: string;
  handle: string;
  name: string;
  city: string;
  photo: string | null;
  bio: string;
  worlds: string[];
  vetted: boolean;
  replyTime: string;
  since: string;
  portfolio: string[];
};

// What clients see on your shopper card and public profile.
export function ShopperEditForm(p: Props) {
  const router = useRouter();
  const [name, setName] = useState(p.name);
  const [photo, setPhoto] = useState(p.photo);
  const [city, setCity] = useState(p.city);
  const [bio, setBio] = useState(p.bio);
  const [worlds, setWorlds] = useState<string[]>(p.worlds);
  const [replyTime, setReplyTime] = useState(p.replyTime);
  const [portfolio, setPortfolio] = useState<string[]>(p.portfolio);
  const [worldLimit, setWorldLimit] = useState(false);
  const maxWorlds = p.vetted ? VETTED_SHOPPER_WORLDS : NEW_SHOPPER_WORLDS;
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [piecesBusy, setPiecesBusy] = useState(false);
  const [error, setError] = useState("");
  const thisYear = new Date().getFullYear();

  async function save() {
    if (!name.trim()) return setError("Add the name clients will see.");
    if (!city.trim()) return setError("Add the city you shop from.");
    setBusy(true);
    setError("");
    const supabase = createClient();
    const [a, b] = await Promise.all([
      supabase
        .from("shoppers")
        .update({ name: name.trim(), city: cityCountry(city), bio: bio.trim() || null, worlds, reply_time: replyTime || null, portfolio })
        .eq("id", p.userId),
      // the photo lives on your profile and is copied to your shopper card
      supabase.from("profiles").update({ avatar_url: photo }).eq("id", p.userId),
    ]);
    if (!b.error && photo !== p.photo) await clearOldAvatars(supabase, p.userId, photo);
    setBusy(false);
    // P0001: the database says why, like a city where shoppers aren't open yet
    if (a.error || b.error) return setError(a.error?.code === "P0001" ? a.error.message : "Couldn't save. Try again.");
    router.push("/shopper/profile");
    router.refresh();
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="mt-4 space-y-5"
    >
      <PhotoPicker userId={p.userId} photo={photo} name={name} onChange={setPhoto} onBusy={setPhotoBusy} />

      <div className="space-y-3">
        <label className={`${label} block`}>
          Name clients see
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="nickname" className={`${input} mt-1 normal-case`} />
          <span className="mt-1 block text-[10px] font-normal normal-case text-text/70">A nickname is fine. Your legal name stays private.</span>
        </label>
        <div>
          <p className={label}>Handle</p>
          <p className="pt-1 text-[11px] text-heading">@{p.handle}</p>
          <p className="text-[10px] text-text/70">Ask us if you need it changed.</p>
        </div>
        <div>
          <p className={label}>City you shop from</p>
          <div className="mt-1">
            <CityField className={input} defaultValue={p.city} onChange={setCity} title="City you shop from" />
          </div>
        </div>
        <label className={`${label} block`}>
          About you
          <textarea
            rows={4}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            maxLength={400}
            placeholder="What you source, where you have contacts, how you check pieces..."
            className="mt-1 w-full border border-line bg-transparent px-3 py-2 text-[12px] normal-case text-heading outline-none placeholder:text-text/60 focus:border-heading md:text-[12px]"
          />
          <span className="block text-right text-[10px] normal-case text-text/70">{bio.length}/400</span>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className={label}>
            Usually replies
            <select value={replyTime} onChange={(e) => setReplyTime(e.target.value)} className={`${input} mt-1 bg-bg normal-case`}>
              <option value="">Not set</option>
              {REPLY_TIMES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          {/* set by itself: the year you became a shopper */}
          <div className={label}>
            Shopping since
            <p className="mt-1 flex h-9 items-center text-[12px] normal-case text-heading">{p.since || thisYear}</p>
          </div>
        </div>
      </div>

      <div className={section}>
        <h2 className="text-[12px] font-semibold text-heading">Worlds you shop in</h2>
        <p className="pb-2 pt-0.5 text-[11px] text-text">{`Pick 2 to ${maxWorlds}.`}</p>
        <WorldPicker
          value={worlds}
          onChange={(v) => {
            setWorlds(v);
            setWorldLimit(false);
          }}
          max={maxWorlds}
          onLimit={() => setWorldLimit(true)}
        />
        {worldLimit && (
          <p role="status" className="mt-2 text-[11px] text-heading">
            {p.vetted ? (
              <>Up to {VETTED_SHOPPER_WORLDS} worlds. Drop one to pick another.</>
            ) : (
              <>
                Up to {NEW_SHOPPER_WORLDS} worlds for now. Drop one to swap, or{" "}
                <Link href="/shopper/profile" className="font-semibold underline underline-offset-2">
                  get vetted
                </Link>{" "}
                for up to {VETTED_SHOPPER_WORLDS}.
              </>
            )}
          </p>
        )}
      </div>

      <div className={section}>
        <h2 className="text-[12px] font-semibold text-heading">Pieces sourced</h2>
        <p className="pb-2 pt-0.5 text-[11px] text-text">Photos of pieces you found.</p>
        <PortfolioPicker userId={p.userId} value={portfolio} onChange={setPortfolio} onBusy={setPiecesBusy} />
      </div>

      {error && (
        <p role="alert" className="text-[11px] text-down">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={busy || photoBusy || piecesBusy} className="h-9 flex-1 bg-accent text-[11px] font-semibold text-accent-text disabled:opacity-60">
          {busy ? "Saving…" : "Save"}
        </button>
        <Link href="/shopper/profile" className="grid h-9 place-items-center border border-heading px-5 text-[11px] font-semibold text-heading">
          Cancel
        </Link>
      </div>
    </form>
  );
}
