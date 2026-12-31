"use client";

import { newId } from "@/lib/new-id";
import { PHOTO_MAX_MB, PIECE_SIZE, shrinkPhoto } from "@/lib/photos";
import { cityCountry } from "@/lib/cities";
import Link from "next/link";
import { ItemPhoto } from "@/components/ui/ItemPhoto";
import { VettedBadge } from "@/components/ui/VettedBadge";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Motto } from "@/components/brand/Motto";
import { QuestionMark } from "@/components/brand/Wordmark";
import { ReviewNote } from "@/components/ui/ReviewNote";
import { BUDGETS, budgetLabel, CONDITIONS, CURRENCIES, worldsFor, type World } from "@/lib/catalog";
import { fullName, type Item } from "@/lib/items";
import type { ShopperCard } from "@/lib/requests";
import { createClient } from "@/lib/supabase/client";
import { AskToAdd } from "@/components/ui/AddToHome";
import { AskForAlerts } from "@/components/ui/AlertsAsk";
import { useOnLeave } from "@/lib/use-on-leave";
import { SPEEDS, type Speed } from "@/lib/ship-prices";
import { CityField, hasCountry } from "./CityField";
import { FITS, guessFit, guessKind, kindFromWorld, kindOf, KINDS, needsFit, type Fit, type Kind } from "@/lib/kinds";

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

function Field({ label, hint, optional, error, id, children }: { label: string; hint?: string; optional?: boolean; error?: string; id?: string; children: React.ReactNode }) {
  return (
    <div id={id} className="scroll-mt-20 pt-3 md:pt-4">
      <p className={`text-[10px] font-medium uppercase ${error ? "text-down" : "text-text"}`}>
        {label}
        {optional && <span className="ml-1 normal-case text-text/60">optional</span>}
      </p>
      {hint && <p className="text-[11px] text-text/80">{hint}</p>}
      <div className="pt-1.5">{children}</div>
      {error && (
        <p role="alert" className="pt-1 text-[11px] text-down">
          {error}
        </p>
      )}
    </div>
  );
}

const input =
  "h-8 w-full border border-line bg-transparent px-2.5 text-[12px] md:text-[11px] text-heading outline-none placeholder:text-text/60 focus:border-heading";

const CONDITION_IDS: Record<string, string> = { "Brand new": "brand_new", "Like new": "like_new", Used: "used", Any: "any" };
const DRAFT_KEY = "request-draft"; // kept on this device while you fill it in
const DRAFT_HOURS = 24; // an unsent draft clears itself after this
const MAX_PHOTOS = 5;

// the item a request was started from
type Piece = Pick<Item, "id" | "name" | "brand" | "photos"> & Partial<Pick<Item, "kind" | "sizes" | "world">>;

// what the piece is: the item's own, or a guess for drafts saved before items had one
const pieceKind = (p: Piece): Kind => p.kind ?? guessKind(p.name, p.world);

// the boxes Send checks, in the order they're on the page
type Need = "piece" | "kind" | "fit" | "size" | "when" | "speed" | "city";

// today, as the date box wants it (on this device)
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export type Draft = {
  savedAt?: number;
  item?: Piece | null;
  piece: string;
  world: World | null;
  kind?: Kind | null;
  fit?: Fit | null;
  needBy?: string | null; // a date, or null for no rush
  speed?: Speed | null;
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

// what you answered last time, filled in for you
export type LastAnswers = { fit: Fit | null; city: string };

// a request that waits for our team, opened again to change it
export type EditRequest = Omit<Draft, "savedAt"> & { id: string; photos: string[] };

// The "?" request: the client describes the piece, a vetted shopper quotes.
// Anyone can fill it in; sending needs an account. If you're signed out,
// what you typed is kept while you sign in, then you send it.
// `edit`: change one that was already sent, while our team looks at it.
export function RequestForm({ shoppers, fromItem, myWorlds, myCurrency, edit = null, last }: { shoppers: ShopperCard[]; fromItem: Item | null; myWorlds: string[]; myCurrency: string; edit?: EditRequest | null; last: LastAnswers }) {
  const params = useSearchParams();
  const router = useRouter();
  const fromParam = params.get("shopper");
  // fit and city from your last request; an old one with no country is asked again
  const [mine, setMine] = useState<LastAnswers>({ fit: last.fit, city: hasCountry(last.city) ? cityCountry(last.city) : "" });
  // started from a piece in the app: fill in what we know (all still editable)
  const [item, setItem] = useState<Piece | null>(edit ? (edit.item ?? null) : fromItem);
  const [piece, setPiece] = useState(edit ? edit.piece : fromItem ? fromItem.name : (params.get("q") ?? ""));
  const [world, setWorld] = useState<World | null>(edit ? edit.world : ((fromItem?.world as World | undefined) ?? null));
  const [kind, setKindRaw] = useState<Kind | null>(edit ? (edit.kind ?? null) : (fromItem?.kind ?? null)); // asked only when starting from scratch
  const [fit, setFit] = useState<Fit | null>(edit ? (edit.fit ?? null) : ((fromItem && guessFit(fromItem.name)) ?? mine.fit));
  const [needBy, setNeedBy] = useState<string | null>(edit?.needBy ?? null); // null = no rush
  const [speed, setSpeed] = useState<Speed | null>(edit?.speed ?? null);
  const [brand, setBrand] = useState(edit ? edit.brand : (fromItem?.brand ?? ""));
  const [size, setSize] = useState(edit ? edit.size : fromItem ? (params.get("size") ?? "").slice(0, 40) : "");
  const [condition, setCondition] = useState(edit?.condition ?? CONDITIONS.find((c) => c === params.get("condition")) ?? CONDITIONS[0]);
  const [budget, setBudget] = useState(edit?.budget ?? BUDGETS[0].id);
  const [currency, setCurrency] = useState(edit?.currency ?? myCurrency);
  const [link, setLink] = useState(edit?.link ?? "");
  const [notes, setNotes] = useState(edit?.notes ?? "");
  const [city, setCity] = useState(edit ? edit.city : mine.city);
  const [cityKey, setCityKey] = useState(0); // remounts the city box when a draft is restored
  const [shopper, setShopper] = useState<string | null>(
    edit ? edit.shopper : (shoppers.find((s) => s.handle === fromParam || s.id === fromParam)?.id ?? null),
  );
  const [photos, setPhotos] = useState<File[]>([]);
  const [photoError, setPhotoError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [need, setNeed] = useState<{ at: Need; say: string } | null>(null); // the first box still missing
  const [notice, setNotice] = useState("");
  const [sent, setSent] = useState(false);
  const [inReview, setInReview] = useState(false); // sent, and our team looks at it first
  const [sentId, setSentId] = useState("");
  const [stopped, setStopped] = useState(""); // what we can't source, as it was typed
  const [lostPhotos, setLostPhotos] = useState(0); // didn't upload with the request
  // left while sending (to sign in) or after sending: be ready for the next visit
  useOnLeave(() => {
    setBusy(false);
    if (!sent || edit) return;
    setSent(false);
    clearDraft();
  });

  const chosen = shoppers.find((s) => s.id === shopper);
  const asking = JSON.stringify([piece, brand, notes, link, kind, world, item?.id]); // changing any of it clears "We can't source this"
  const isStopped = stopped === asking;
  const sentPhotos = edit?.photos.length ?? 0; // already on the request
  // a new type never keeps the old one's size (no shoe size on a bag)
  const setKind = (k: Kind | null) => {
    if (k !== kind) setSize("");
    setKindRaw(k);
    if (need?.at === "kind") setNeed(null);
  };
  const type = kindOf(item ? pieceKind(item) : kind); // what sets the size box
  const itemSizes = item?.sizes ?? [];

  // an unsent draft (or one kept while signing in) comes back, unless this
  // visit started from a piece or a search, which starts fresh
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    if (edit) return;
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
      setKindRaw(d.kind ?? (d.item ? pieceKind(d.item) : null));
      setFit((f) => d.fit ?? f); // or what was filled in from last time
      setNeedBy(d.needBy && d.needBy >= today() ? d.needBy : null);
      setSpeed(d.speed ?? null);
      setBrand(d.brand);
      setSize(d.size);
      setCondition(d.condition);
      setBudget(d.budget);
      setCurrency(d.currency);
      setLink(d.link);
      setNotes(d.notes);
      setCity((c) => d.city || c);
      setCityKey((k) => k + 1);
      setShopper(d.shopper);
      setRestored(true);
      setNotice(afterSignIn ? "Your request is back. Add any photos again, then send." : "");
      /* eslint-enable react-hooks/set-state-in-effect */
    } catch {}
  }, [params, edit]);

  // save as you type (photos can't be kept)
  useEffect(() => {
    if (sent || edit) return;
    if (!piece.trim() && !brand.trim() && !size.trim() && !notes.trim() && !link.trim()) return;
    const draft: Draft = { savedAt: Date.now(), item, piece, world, kind, fit, needBy, speed, brand, size, condition, budget, currency, link, notes, city, shopper };
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  }, [sent, edit, item, piece, world, kind, fit, needBy, speed, brand, size, condition, budget, currency, link, notes, city, shopper]);

  // once you've changed something: remember its name on the account too, for
  // one reminder if you don't send it (never for a form you only opened)
  const touched = useRef(false);
  useEffect(() => {
    if (!touched.current || sent || busy || edit) return;
    const t = setTimeout(async () => {
      const supabase = createClient();
      const { data } = await supabase.auth.getSession();
      if (data.session) await supabase.rpc("save_draft", { p_piece: piece });
    }, 3000);
    return () => clearTimeout(t);
  }, [sent, busy, edit, piece, world, speed, brand, size, condition, budget, link, notes, city, shopper]);

  function clearDraft() {
    localStorage.removeItem(DRAFT_KEY);
    touched.current = true; // an empty name clears the reminder
    setItem(null);
    setPiece("");
    setWorld(null);
    setKindRaw(null);
    setFit(mine.fit);
    setNeedBy(null);
    setSpeed(null);
    setBrand("");
    setSize("");
    setNeed(null);
    setCondition(CONDITIONS[0]);
    setBudget(BUDGETS[0].id);
    setLink("");
    setNotes("");
    setCity(mine.city);
    setCityKey((k) => k + 1);
    setShopper(null);
    setPhotos([]);
    setRestored(false);
    setNotice("");
  }

  // the first box still missing: say so there and go to it
  function missing(): { at: Need; say: string } | null {
    if (!piece.trim()) return { at: "piece", say: "Say what you're looking for." };
    if (piece.trim().length < 2) return { at: "piece", say: "That's too short. Add the full name." };
    if (!type) return { at: "kind", say: "Pick what it is." };
    if (needsFit(type.id) && !fit) return { at: "fit", say: "Pick men's, women's, unisex or kids." };
    if (type.needsSize && !size.trim()) return { at: "size", say: "Add your size." };
    if (needBy !== null && (!needBy || needBy < today())) return { at: "when", say: "Pick a date from today on, or No rush." };
    if (!speed) return { at: "speed", say: "Pick Standard or Express." };
    if (!hasCountry(city)) return { at: "city", say: city.trim() ? "Pick the town from the list, with its country." : "Add where it's going." };
    return null;
  }

  // `ask`: we said we can't source it, and they ask our team to look
  async function send(ask = false) {
    const gap = missing();
    setNeed(gap);
    if (gap) {
      setError("");
      const box = document.getElementById(`need-${gap.at}`);
      box?.scrollIntoView({ behavior: "smooth", block: "center" });
      box?.querySelector<HTMLElement>("input, button")?.focus({ preventScroll: true });
      return;
    }
    setBusy(true);
    setError("");
    const supabase = createClient();

    // signed out: keep the request, sign in, come back
    const { data: auth } = await supabase.auth.getSession();
    if (!auth.session) {
      const draft: Draft = { savedAt: Date.now(), item, piece, world, kind, fit, needBy, speed, brand, size, condition, budget, currency, link, notes, city, shopper };
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      sessionStorage.setItem(DRAFT_KEY, "1"); // back from signing in: bring it back
      router.push("/login?next=/request");
      return;
    }

    const fields = {
      title: piece.trim().slice(0, 200),
      world,
      kind: type?.id ?? null,
      fit: type && needsFit(type.id) ? fit : null,
      need_by: needBy || null,
      speed,
      brand: brand.trim() || null,
      size: type?.id === "other" ? null : size.trim() || null,
      condition: CONDITION_IDS[condition] ?? "any",
      budget,
      currency,
      links: link.trim() ? [link.trim()] : [],
      notes: notes.trim() || null,
      ship_to: cityCountry(city) || null,
      shopper_id: shopper,
      product_id: item?.id ?? null,
    };
    // the database checks what it asks for before any shopper sees it
    const { data, error } = edit
      ? await supabase.from("requests").update(fields).eq("id", edit.id).select("id, status").maybeSingle()
      : await supabase.rpc("send_request", { p_request: fields, p_ask: ask });
    const request = data as { id: string; status: string; stopped?: undefined } | { stopped: true } | null;
    if (error || !request) {
      setBusy(false);
      // P0452: paused or suspended, said by the database
      return setError(error?.code === "P0452" ? error.message : edit ? "This request can't be changed any more. See it in Orders." : "Couldn't send. Try again.");
    }
    if (request.stopped) {
      setBusy(false);
      return setStopped(asking);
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
        const path = `${request.id}/${newId()}.${ext}`;
        const { error } = await storage.upload(path, small ?? file, { contentType: small ? "image/jpeg" : file.type });
        if (!error) paths.push(path);
      }
      const linked = paths.length ? await supabase.from("requests").update({ photos: [...(edit?.photos ?? []), ...paths] }).eq("id", request.id) : null;
      lost = linked?.error ? photos.length : photos.length - paths.length;
    }

    if (!edit) localStorage.removeItem(DRAFT_KEY);
    setMine((m) => ({ fit: fields.fit ?? m.fit, city: fields.ship_to ?? m.city }));
    setLostPhotos(lost);
    setInReview(request.status === "review");
    setSentId(request.id);
    setBusy(false);
    setSent(true);
  }

  if (sent) {
    return (
      <div className="flex min-h-[60dvh] flex-col items-start justify-center px-4 md:items-center md:text-center">
        <span className="grid size-12 place-items-center rounded-full bg-white text-cobalt">
          <QuestionMark size={20} />
        </span>
        <h1 className="font-display mt-4 text-[14px] text-heading">{inReview ? (edit ? "Still in review" : "In review") : edit ? "Changes saved" : "Request sent"}</h1>
        {!inReview && (
          <p className="mt-0.5 text-[11px] font-medium text-heading">
            <Motto>You named the SWAG. Now we find it.</Motto>
          </p>
        )}
        <AskToAdd side="client" />
        <AskForAlerts />
        <p className="mt-1 max-w-[36ch] text-[11px] text-text">
          {inReview ? (
            <>
              <span className="block pb-0.5 font-semibold text-heading">Shoppers can&apos;t see “{piece}” yet.</span>
              <ReviewNote />
            </>
          ) : (
            <>
              {chosen ? `${chosen.name} has` : "Our shoppers have"} your request for “{piece}”. You&apos;ll get a quote in Orders, usually within a day.
            </>
          )}
        </p>
        {lostPhotos > 0 && (
          <p role="alert" className="mt-2 max-w-[36ch] text-[11px] text-down">
            {lostPhotos === 1 ? "1 photo" : `${lostPhotos} photos`} didn&apos;t upload. Your request still went through.
          </p>
        )}
        <div className="mt-5 flex gap-2">
          <Link href="/orders" className="inline-flex h-9 items-center bg-accent px-4 text-[11px] font-semibold text-accent-text">
            Go to Orders
          </Link>
          {inReview && !edit && (
            <Link href={`/request?edit=${sentId}`} className="inline-flex h-9 items-center border border-line px-4 text-[11px] font-medium text-heading">
              Edit
            </Link>
          )}
          {!edit && (
          <button
            type="button"
            onClick={() => {
              setSent(false);
              setItem(null);
              setPiece("");
              setKindRaw(null);
              setFit(mine.fit);
              setNeedBy(null);
              setSpeed(null);
              setBrand("");
              setSize("");
              setLink("");
              setNotes("");
              setPhotos([]);
            }}
            className="h-9 border border-line px-4 text-[11px] font-medium text-heading"
          >
            New request
          </button>
          )}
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
        <h1 className="font-display text-[14px] leading-tight text-heading md:text-[16px]">{edit ? "Edit request" : "Name it?"}</h1>
        <p className="text-[11px] text-text">{edit ? "Our team is checking it. Shoppers can't see it yet." : "Tell us the piece. A shopper finds it and quotes you."}</p>

        {(restored || item) && (
          <div className="mt-3 flex items-center gap-3 border border-line px-2.5 py-1.5">
            {item && <ItemPhoto src={item.photos[0]} px={48} className="size-10 flex-none" />}
            <span className="min-w-0 flex-1 text-[11px] text-text">
              {item ? <b className="block truncate text-[11px] text-heading">{fullName(item)}</b> : null}
              {restored ? "Draft saved on this device for 24 hours." : "Change anything you need."}
            </span>
            {!edit && (
              <button type="button" onClick={clearDraft} className="h-7 flex-none border border-line px-2.5 text-[11px] font-semibold text-heading">
                Clear
              </button>
            )}
          </div>
        )}

        <Field label="What are you looking for?" id="need-piece" error={need?.at === "piece" ? need.say : undefined}>
          <input
            value={piece}
            onChange={(e) => {
              setPiece(e.target.value);
              if (need?.at === "piece") setNeed(null);
            }}
            placeholder="e.g. Jordan 4 Black Cat"
            className={input}
          />
        </Field>

        {/* from scratch only: what it is sets the size box (an item already knows) */}
        {!item && (
          <Field label="What is it?" id="need-kind" error={need?.at === "kind" ? need.say : undefined}>
            <div className={`flex flex-wrap gap-1.5 ${need?.at === "kind" ? "outline outline-1 outline-offset-2 outline-down" : ""}`}>
              {KINDS.map((k) => (
                <Chip key={k.id} on={kind === k.id} onClick={() => setKind(k.id)}>
                  {k.label}
                </Chip>
              ))}
            </div>
          </Field>
        )}

        <Field label="World" optional>
          <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
            {worldsFor(myWorlds).map((w) => (
              <Chip
                key={w.id}
                on={world === w.id}
                onClick={() => {
                  const next = world === w.id ? null : w.id;
                  setWorld(next);
                  // a world that settles it (Sneakers are shoes) fills an empty type
                  if (!item && !kind && kindFromWorld(next)) setKind(kindFromWorld(next));
                }}
              >
                {w.label}
              </Chip>
            ))}
          </div>
        </Field>

        {/* men's or women's: their sizes differ */}
        {type && needsFit(type.id) && (
          <Field label="Fit" id="need-fit" error={need?.at === "fit" ? need.say : undefined}>
            <div className="flex flex-wrap gap-1.5">
              {FITS.map((f) => (
                <Chip
                  key={f.id}
                  on={fit === f.id}
                  onClick={() => {
                    setFit(f.id);
                    if (need?.at === "fit") setNeed(null);
                  }}
                >
                  {f.label}
                </Chip>
              ))}
            </div>
          </Field>
        )}

        <div className={type && type.id !== "other" ? "grid grid-cols-2 gap-3" : ""}>
          <Field label="Brand" optional>
            <input value={brand} onChange={(e) => setBrand(e.target.value)} maxLength={80} placeholder="e.g. Nike" className={input} />
          </Field>
          {type && type.id !== "other" && (
            <Field label="Size" optional={!type.needsSize} id="need-size" error={need?.at === "size" ? need.say : undefined}>
              <input
                value={size}
                onChange={(e) => {
                  setSize(e.target.value);
                  if (need?.at === "size") setNeed(null);
                }}
                maxLength={40}
                placeholder={itemSizes.length ? "Pick or type" : type.size}
                className={input}
              />
            </Field>
          )}
        </div>
        {/* the item's own sizes, one tap */}
        {type && type.id !== "other" && itemSizes.length > 0 && (
          <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 pt-1.5 md:mx-0 md:flex-wrap md:px-0">
            {itemSizes.map((sz) => (
              <Chip
                key={sz}
                on={size === sz}
                onClick={() => {
                  setSize(size === sz ? "" : sz);
                  if (need?.at === "size") setNeed(null);
                }}
              >
                {sz}
              </Chip>
            ))}
          </div>
        )}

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

        <Field label="When do you need it?" id="need-when" error={need?.at === "when" ? need.say : undefined}>
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip on={needBy === null} onClick={() => setNeedBy(null)}>
              No rush
            </Chip>
            <Chip on={needBy !== null} onClick={() => needBy === null && setNeedBy("")}>
              By a date
            </Chip>
            {needBy !== null && (
              <input
                type="date"
                aria-label="Needed by"
                min={today()}
                value={needBy}
                onChange={(e) => {
                  setNeedBy(e.target.value);
                  if (need?.at === "when") setNeed(null);
                }}
                className="h-7 border border-line bg-transparent px-2 text-[12px] text-heading outline-none [color-scheme:dark] focus:border-heading md:text-[11px]"
              />
            )}
          </div>
        </Field>

        <Field
          label="Shipping speed"
          hint="Shipping speed only. Finding your item takes separate time."
          id="need-speed"
          error={need?.at === "speed" ? need.say : undefined}
        >
          <div className="flex flex-wrap gap-1.5">
            {SPEEDS.map((s) => (
              <Chip key={s.id} on={speed === s.id} onClick={() => {
                  setSpeed(s.id);
                  if (need?.at === "speed") setNeed(null);
                }}>
                {s.label}
              </Chip>
            ))}
          </div>
        </Field>

        <Field label="Photos or links" optional hint={item ? "Anything that shows the exact piece." : "A photo gets you faster quotes."}>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex h-8 cursor-pointer items-center justify-center border border-dashed border-line text-[11px] text-text hover:text-heading">
              <input
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  const images = files.filter((f) => f.type.startsWith("image/"));
                  const picked = [...photos, ...images.filter((f) => f.size <= PHOTO_MAX_MB * 1024 * 1024)];
                  const room = MAX_PHOTOS - sentPhotos;
                  setPhotos(picked.slice(0, room));
                  if (images.length < files.length) setPhotoError("Pick a photo.");
                  else if (picked.length < photos.length + images.length) setPhotoError(`Each photo must be under ${PHOTO_MAX_MB} MB.`);
                  else setPhotoError(picked.length > room ? `Up to ${MAX_PHOTOS} photos.` : "");
                  e.target.value = "";
                }}
              />
              {photos.length || sentPhotos ? `${photos.length + sentPhotos} of ${MAX_PHOTOS} added` : "+ Add photos"}
            </label>
            <input type="url" aria-label="Listing link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Listing link" className={input} />
          </div>
          {photoError && (
            <p role="alert" className="mt-1 text-[11px] text-down">
              {photoError}
            </p>
          )}
          {photos.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setPhotos([]);
                setPhotoError("");
              }}
              className="mt-1 text-[11px] text-text underline underline-offset-2"
            >
              {sentPhotos ? "Remove new photos" : "Remove photos"}
            </button>
          )}
        </Field>

        <Field label="Anything else?" optional>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={1000}
            placeholder="Colour, year, deadline..."
            className={`${input} h-auto py-1.5`}
          />
        </Field>

        <Field label="Where's it going?" id="need-city" error={need?.at === "city" ? need.say : undefined}>
          <CityField
            key={cityKey}
            className={input}
            defaultValue={city}
            onChange={(v) => {
              setCity(v);
              if (need?.at === "city") setNeed(null);
            }}
          />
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
                  <b className="block text-[11px] text-heading">Any shopper</b>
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
                    <b className="flex items-center gap-1.5 text-[11px] text-heading">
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
        {isStopped ? (
          <div role="alert" className="mt-3 border border-line p-3">
            <p className="text-[12px] font-semibold text-heading">We can&apos;t source this item.</p>
            <p className="pt-0.5 text-[11px] text-text">Is that a mistake? Change the words, or ask our team to look.</p>
            <button type="button" onClick={() => send(true)} disabled={busy} className="mt-2.5 h-9 w-full bg-accent text-[12px] font-semibold text-accent-text disabled:opacity-60">
              {busy ? "Sending…" : "Ask our team"}
            </button>
          </div>
        ) : (
          <button
            type="submit"
            disabled={busy}
            className="mt-3 flex h-9 w-full items-center justify-center gap-2 bg-accent text-[12px] font-semibold text-accent-text disabled:opacity-60"
          >
            <QuestionMark size={13} /> {edit ? (busy ? "Saving…" : "Save changes") : busy ? "Sending…" : "Send request"}
          </button>
        )}
        <p className="pt-2 text-[10px] text-text">Free to ask. Pay only if you accept a quote.</p>
      </aside>
    </form>
  );
}
