"use client";

import { PIECE_SIZE, shrinkPhoto } from "@/lib/photos";
import { cityCountry } from "@/lib/cities";
import Link from "next/link";
import { ItemPhoto } from "@/components/ui/ItemPhoto";
import { VettedBadge } from "@/components/ui/VettedBadge";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Motto } from "@/components/brand/Motto";
import { QuestionMark } from "@/components/brand/Wordmark";
import { BUDGETS, budgetLabel, CONDITIONS, CURRENCIES, worldsFor, type World } from "@/lib/catalog";
import { fullName, type Item } from "@/lib/items";
import type { ShopperCard } from "@/lib/requests";
import { createClient } from "@/lib/supabase/client";
import { AskToAdd } from "@/components/ui/AddToHome";
import { AskForAlerts } from "@/components/ui/AlertsAsk";
import { useOnLeave } from "@/lib/use-on-leave";
import { CityField } from "./CityField";

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={
        on
          ? "h-7 flex-none bg-accent px-2.5 text-[10px] font-bold text-accent-text md:h-7 md:px-3 md:text-[11px]"
          : "h-7 flex-none border border-line px-2.5 text-[10px] font-medium text-text hover:text-heading md:h-7 md:px-3 md:text-[11px]"
      }
    >
      {children}
    </button>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="pt-3 md:pt-4">
      <p className="text-[10px] font-medium uppercase text-text">{label}</p>
      {hint && <p className="text-[11px] text-text/80">{hint}</p>}
      <div className="pt-1.5">{children}</div>
    </div>
  );
}

const input =
  "h-8 w-full border border-line bg-transparent px-2.5 text-[13px] md:text-[12px] text-heading outline-none placeholder:text-text/60 focus:border-heading";

const CONDITION_IDS: Record<string, string> = { "Brand new": "brand_new", "Like new": "like_new", Used: "used", Any: "any" };
const DRAFT_KEY = "request-draft"; // kept on this device while you fill it in
const DRAFT_HOURS = 24; // an unsent draft clears itself after this
const MAX_PHOTOS = 5;

// the item a request was started from
type Piece = Pick<Item, "id" | "name" | "brand" | "photos">;

type Draft = {
  savedAt?: number;
  item?: Piece | null;
  piece: string;
  world: World | null;
  brand: string;
  size: string;
  condition: string;
  budget: string;
  currency: string;
  link: string;
  notes: string;
  city: string;
  shopper: string | null;
};

// The "?" request: the client describes the piece, a vetted shopper quotes.
// Anyone can fill it in; sending needs an account. If you're signed out,
// what you typed is kept while you sign in, then you send it.
export function RequestForm({ shoppers, fromItem, myWorlds }: { shoppers: ShopperCard[]; fromItem: Item | null; myWorlds: string[] }) {
  const params = useSearchParams();
  const router = useRouter();
  const fromParam = params.get("shopper");
  // started from a piece in the app: fill in what we know (all still editable)
  const [item, setItem] = useState<Piece | null>(fromItem);
  const [piece, setPiece] = useState(fromItem ? fromItem.name : (params.get("q") ?? ""));
  const [world, setWorld] = useState<World | null>((fromItem?.world as World | undefined) ?? null);
  const [brand, setBrand] = useState(fromItem?.brand ?? "");
  const [size, setSize] = useState(fromItem ? (params.get("size") ?? "").slice(0, 40) : "");
  const [condition, setCondition] = useState(CONDITIONS.find((c) => c === params.get("condition")) ?? CONDITIONS[0]);
  const [budget, setBudget] = useState(BUDGETS[0].id);
  const [currency, setCurrency] = useState("USD");
  const [link, setLink] = useState("");
  const [notes, setNotes] = useState("");
  const [city, setCity] = useState("");
  const [cityKey, setCityKey] = useState(0); // remounts the city box when a draft is restored
  const [shopper, setShopper] = useState<string | null>(
    shoppers.find((s) => s.handle === fromParam || s.id === fromParam)?.id ?? null,
  );
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sent, setSent] = useState(false);
  const [lostPhotos, setLostPhotos] = useState(0); // didn't upload with the request
  // left while sending (to sign in) or after sending: be ready for the next visit
  useOnLeave(() => {
    setBusy(false);
    if (!sent) return;
    setSent(false);
    clearDraft();
  });

  const chosen = shoppers.find((s) => s.id === shopper);

  // an unsent draft (or one kept while signing in) comes back, unless this
  // visit started from a piece or a search, which starts fresh
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) {
      // from the reminder, on another device than it was started on: at least its name
      if (!params.get("left")) return;
      let here = true;
      createClient()
        .from("request_drafts")
        .select("piece")
        .maybeSingle()
        .then(({ data }) => here && data && setPiece((p) => p || data.piece));
      return () => {
        here = false;
      };
    }
    try {
      const d: Draft = JSON.parse(raw);
      const old = !d.savedAt || Date.now() - d.savedAt > DRAFT_HOURS * 3600_000;
      if (old) return localStorage.removeItem(DRAFT_KEY);
      const fresh = params.get("item") || params.get("q") || params.get("shopper");
      const afterSignIn = sessionStorage.getItem(DRAFT_KEY) === "1";
      sessionStorage.removeItem(DRAFT_KEY);
      if (fresh && !afterSignIn) return;
      /* eslint-disable react-hooks/set-state-in-effect */
      setItem(d.item ?? null);
      setPiece(d.piece);
      setWorld(d.world);
      setBrand(d.brand);
      setSize(d.size);
      setCondition(d.condition);
      setBudget(d.budget);
      setCurrency(d.currency);
      setLink(d.link);
      setNotes(d.notes);
      setCity(d.city);
      setCityKey((k) => k + 1);
      setShopper(d.shopper);
      setRestored(true);
      setNotice(afterSignIn ? "Your request is back. Add any photos again, then send." : "");
      /* eslint-enable react-hooks/set-state-in-effect */
    } catch {}
  }, [params]);

  // save as you type (photos can't be kept)
  useEffect(() => {
    if (sent) return;
    if (!piece.trim() && !brand.trim() && !size.trim() && !notes.trim() && !link.trim()) return;
    const draft: Draft = { savedAt: Date.now(), item, piece, world, brand, size, condition, budget, currency, link, notes, city, shopper };
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  }, [sent, item, piece, world, brand, size, condition, budget, currency, link, notes, city, shopper]);

  // once you've changed something: remember its name on the account too, for
  // one reminder if you don't send it (never for a form you only opened)
  const touched = useRef(false);
  useEffect(() => {
    if (!touched.current || sent || busy) return;
    const t = setTimeout(async () => {
      const supabase = createClient();
      const { data } = await supabase.auth.getSession();
      if (data.session) await supabase.rpc("save_draft", { p_piece: piece });
    }, 3000);
    return () => clearTimeout(t);
  }, [sent, busy, piece, world, brand, size, condition, budget, link, notes, city, shopper]);

  function clearDraft() {
    localStorage.removeItem(DRAFT_KEY);
    touched.current = true; // an empty name clears the reminder
    setItem(null);
    setPiece("");
    setWorld(null);
    setBrand("");
    setSize("");
    setCondition(CONDITIONS[0]);
    setBudget(BUDGETS[0].id);
    setLink("");
    setNotes("");
    setCity("");
    setCityKey((k) => k + 1);
    setShopper(null);
    setPhotos([]);
    setRestored(false);
    setNotice("");
  }

  async function send() {
    if (!piece.trim()) return setError("Say what you're looking for.");
    setBusy(true);
    setError("");
    const supabase = createClient();

    // signed out: keep the request, sign in, come back
    const { data: auth } = await supabase.auth.getSession();
    if (!auth.session) {
      const draft: Draft = { savedAt: Date.now(), item, piece, world, brand, size, condition, budget, currency, link, notes, city, shopper };
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      sessionStorage.setItem(DRAFT_KEY, "1"); // back from signing in: bring it back
      router.push("/login?next=/request");
      return;
    }

    const { data: request, error } = await supabase
      .from("requests")
      .insert({
        title: piece.trim().slice(0, 200),
        world,
        brand: brand.trim() || null,
        size: size.trim() || null,
        condition: CONDITION_IDS[condition] ?? "any",
        budget,
        currency,
        links: link.trim() ? [link.trim()] : [],
        notes: notes.trim() || null,
        ship_to: cityCountry(city) || null,
        shopper_id: shopper,
        product_id: item?.id ?? null,
      })
      .select("id")
      .single();
    if (error || !request) {
      setBusy(false);
      return setError("Couldn't send. Try again.");
    }

    // photos go in the request's private folder
    let lost = 0;
    if (photos.length) {
      const storage = supabase.storage.from("request-photos");
      const paths: string[] = [];
      for (const file of photos) {
        // made smaller first (a phone photo is often 3 to 5 MB); the original if that fails
        const small = await shrinkPhoto(file, PIECE_SIZE).catch(() => null);
        const ext = small ? "jpg" : (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
        const path = `${request.id}/${crypto.randomUUID()}.${ext}`;
        const { error } = await storage.upload(path, small ?? file, { contentType: small ? "image/jpeg" : file.type });
        if (!error) paths.push(path);
      }
      const linked = paths.length ? await supabase.from("requests").update({ photos: paths }).eq("id", request.id) : null;
      lost = linked?.error ? photos.length : photos.length - paths.length;
    }

    localStorage.removeItem(DRAFT_KEY);
    setLostPhotos(lost);
    setBusy(false);
    setSent(true);
  }

  if (sent) {
    return (
      <div className="flex min-h-[60dvh] flex-col items-start justify-center px-4 md:items-center md:text-center">
        <span className="grid size-12 place-items-center rounded-full bg-white text-cobalt">
          <QuestionMark size={20} />
        </span>
        <h1 className="font-display mt-4 text-[17px] text-heading">Request sent</h1>
        <p className="mt-0.5 text-[12px] font-medium text-heading">
          <Motto>You named the SWAG. Now we find it.</Motto>
        </p>
        <AskToAdd side="client" />
        <AskForAlerts />
        <p className="mt-1 max-w-[36ch] text-[12px] text-text">
          {chosen ? `${chosen.name} has` : "Our shoppers have"} your request for “{piece}”. You&apos;ll get a
          quote in Orders, usually within a day.
        </p>
        {lostPhotos > 0 && (
          <p role="alert" className="mt-2 max-w-[36ch] text-[12px] text-down">
            {lostPhotos === 1 ? "1 photo" : `${lostPhotos} photos`} didn&apos;t upload. Your request still went through.
          </p>
        )}
        <div className="mt-5 flex gap-2">
          <Link href="/orders" className="inline-flex h-9 items-center bg-accent px-4 text-[12px] font-semibold text-accent-text">
            Go to Orders
          </Link>
          <button
            type="button"
            onClick={() => {
              setSent(false);
              setItem(null);
              setPiece("");
              setBrand("");
              setSize("");
              setLink("");
              setNotes("");
              setPhotos([]);
            }}
            className="h-9 border border-line px-4 text-[12px] font-medium text-heading"
          >
            New request
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
      onInput={() => (touched.current = true)}
      onClick={() => (touched.current = true)}
      className="px-4 pb-6 pt-4 md:grid md:grid-cols-[minmax(0,1fr)_320px] md:gap-10 md:pt-8"
    >
      <div>
        <h1 className="font-display text-[17px] leading-tight text-heading md:text-[20px]">Name it?</h1>
        <p className="text-[12px] text-text">Tell us the piece. A shopper finds it and quotes you.</p>

        {(restored || item) && (
          <div className="mt-3 flex items-center gap-3 border border-line px-2.5 py-1.5">
            {item && <ItemPhoto src={item.photos[0]} px={48} className="size-10 flex-none" />}
            <span className="min-w-0 flex-1 text-[11px] text-text">
              {item ? <b className="block truncate text-[12px] text-heading">{fullName(item)}</b> : null}
              {restored ? "Draft saved on this device for 24 hours." : "Change anything you need."}
            </span>
            <button type="button" onClick={clearDraft} className="h-7 flex-none border border-line px-2.5 text-[11px] font-semibold text-heading">
              Clear
            </button>
          </div>
        )}

        <Field label="What are you looking for?">
          <input
            required
            value={piece}
            onChange={(e) => setPiece(e.target.value)}
            placeholder="e.g. Jordan 4 Black Cat"
            className={input}
          />
        </Field>

        <Field label="World">
          <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
            {worldsFor(myWorlds).map((w) => (
              <Chip key={w.id} on={world === w.id} onClick={() => setWorld(world === w.id ? null : w.id)}>
                {w.label}
              </Chip>
            ))}
          </div>
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Brand">
            <input value={brand} onChange={(e) => setBrand(e.target.value)} maxLength={80} placeholder="e.g. Nike" className={input} />
          </Field>
          <Field label="Size">
            <input value={size} onChange={(e) => setSize(e.target.value)} maxLength={40} placeholder="e.g. US 10" className={input} />
          </Field>
        </div>

        <Field label="Condition">
          <div className="flex flex-wrap gap-1.5">
            {CONDITIONS.map((c) => (
              <Chip key={c} on={condition === c} onClick={() => setCondition(c)}>
                {c}
              </Chip>
            ))}
          </div>
        </Field>

        <Field label="Budget" hint="Only your shopper sees this.">
          <div className="flex flex-wrap items-center gap-1.5">
            {/* small label on top; the real (invisible) list sits over it so
                phones open their own picker without zooming */}
            <label className="relative flex h-7 flex-none items-center gap-1 border border-line px-2 text-[10px] font-semibold text-heading md:h-7 md:text-[11px]">
              <span className="sr-only">Currency</span>
              {currency}
              <span aria-hidden="true" className="text-[10px] text-text">▼</span>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="absolute inset-0 cursor-pointer opacity-0"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code}>{c.code}</option>
                ))}
              </select>
            </label>
            {BUDGETS.map((b) => (
              <Chip key={b.id} on={budget === b.id} onClick={() => setBudget(b.id)}>
                {budgetLabel(b, currency)}
              </Chip>
            ))}
          </div>
          {currency !== "USD" && <p className="pt-1.5 text-[10px] text-text/70">Rough conversion from US dollars.</p>}
        </Field>

        <Field label="Photos or links" hint="Anything that shows the exact piece.">
          <div className="grid grid-cols-2 gap-3">
            <label className="flex h-8 cursor-pointer items-center justify-center border border-dashed border-line text-[12px] text-text hover:text-heading">
              <input
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={(e) => {
                  const picked = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith("image/") && f.size <= 10 * 1024 * 1024);
                  setPhotos([...photos, ...picked].slice(0, MAX_PHOTOS));
                  e.target.value = "";
                }}
              />
              {photos.length ? `${photos.length} of ${MAX_PHOTOS} added` : "+ Add photos"}
            </label>
            <input type="url" aria-label="Listing link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Listing link" className={input} />
          </div>
          {photos.length > 0 && (
            <button type="button" onClick={() => setPhotos([])} className="mt-1 text-[11px] text-text underline underline-offset-2">
              Remove photos
            </button>
          )}
        </Field>

        <Field label="Anything else?">
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={1000}
            placeholder="Colour, year, deadline..."
            className={`${input} h-auto py-1.5`}
          />
        </Field>

        <Field label="Where's it going?">
          <CityField key={cityKey} className={input} defaultValue={city} onChange={setCity} />
        </Field>
      </div>

      {/* who shops it, and send */}
      <aside className="md:pt-[60px]">
        <Field label="Who should shop it?">
          <ul className="border-t border-line">
            <li>
              <button
                type="button"
                onClick={() => setShopper(null)}
                aria-pressed={shopper === null}
                className="flex w-full items-center justify-between border-b border-line py-2.5 text-left"
              >
                <span>
                  <b className="block text-[12px] text-heading">Any shopper</b>
                  <small className="text-[10px] text-text">Shoppers can each quote, so you can compare and pick.</small>
                </span>
                <span aria-hidden="true" className={`size-4 border ${shopper === null ? "border-heading bg-heading" : "border-line"}`} />
              </button>
            </li>
            {shoppers.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => setShopper(s.id)}
                  aria-pressed={shopper === s.id}
                  className="flex w-full items-center justify-between border-b border-line py-2.5 text-left"
                >
                  <span>
                    <b className="flex items-center gap-1.5 text-[12px] text-heading">
                      {s.name} {s.vetted && <VettedBadge on="page" icon />}
                    </b>
                    <small className="text-[10px] text-text">
                      {s.city} · {s.rating !== null ? `★ ${s.rating.toFixed(1)}` : "New"} · {s.finds} finds
                    </small>
                  </span>
                  <span aria-hidden="true" className={`size-4 border ${shopper === s.id ? "border-heading bg-heading" : "border-line"}`} />
                </button>
              </li>
            ))}
          </ul>
          <Link href="/shoppers" className="mt-2 inline-block text-[11px] text-text underline-offset-2 hover:underline">
            Meet the shoppers
          </Link>
        </Field>

        {/* what the choice above means, right before sending */}
        <p className="mt-4 border border-line px-3 py-2 text-[11px] leading-snug text-text">
          {chosen ? (
            <>
              Only <b className="text-heading">{chosen.name}</b> sees this. One quote.
            </>
          ) : (
            <>Sent to all shoppers. Pick the best quote.</>
          )}
        </p>

        {notice && !error && (
          <p role="status" className="mt-3 text-[11px] font-semibold text-heading">
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-3 text-[11px] text-down">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="mt-3 flex h-9 w-full items-center justify-center gap-2 bg-accent text-[13px] font-semibold text-accent-text disabled:opacity-60"
        >
          <QuestionMark size={13} /> {busy ? "Sending…" : "Send request"}
        </button>
        <p className="pt-2 text-[10px] text-text">Free to ask. Pay only if you accept a quote.</p>
      </aside>
    </form>
  );
}
