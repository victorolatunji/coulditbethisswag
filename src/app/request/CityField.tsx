"use client";

import { useEffect, useId, useRef, useState } from "react";
import { cityCountry, couldBeRegion, countryList, matchCities, ukCode } from "@/lib/cities";

// region: shown in the list only, to tell same-name towns in one country apart
type Place = { label: string; region?: string; lat?: number; lon?: number; other?: boolean };

// Free worldwide town lookup (OpenStreetMap data via Photon). Fine while we
// build; for launch, swap in Google Places or Mapbox with an API key.
async function lookupCities(q: string, signal: AbortSignal): Promise<Place[]> {
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=10&lang=en&layer=city`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error("lookup failed");
  const data: {
    features: { properties: { name?: string; countrycode?: string; state?: string; county?: string }; geometry: { coordinates: [number, number] } }[];
  } = await res.json();
  const places = data.features
    .filter((f) => f.properties.name && f.properties.countrycode)
    .map((f) => {
      const p = f.properties;
      return {
        label: `${p.name}, ${ukCode(p.countrycode!)}`, // city and country only, never the state
        region: p.state ?? p.county,
        lon: f.geometry.coordinates[0],
        lat: f.geometry.coordinates[1],
      };
    });
  // the same town twice (same name, country and region) shows once
  const seen = new Set<string>();
  return places.filter((p) => {
    const k = `${p.label}|${p.region ?? ""}`;
    return seen.has(k) ? false : (seen.add(k), true);
  });
}

function mapUrl(lat: number, lon: number) {
  const d = 0.08;
  const bbox = [lon - d, lat - d * 0.6, lon + d, lat + d * 0.6].join(",");
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat},${lon}`;
}

// a finished location: "City, CC"
export const hasCountry = (v: string) => /^[^,]+,\s*[A-Z]{2}$/.test(cityCountry(v));

// "Where's it going?" Type a town, pick it, see it on a map. Well-known
// cities come first, then every town the worldwide lookup finds, then your
// own words with a country you pick, so nobody gets stuck.
// Only the city is asked here; the full address comes at checkout.
export function CityField({
  className,
  defaultValue = "",
  onChange,
  id,
  title,
}: {
  className: string;
  defaultValue?: string;
  onChange?: (city: string) => void; // tells the form what's in the box
  id?: string;
  title?: string; // asking for something else than where it ships: no map or checkout line
}) {
  const listId = useId();
  const [value, setRawValue] = useState(() => cityCountry(defaultValue));
  const latest = useRef(value);
  const setValue = (v: string) => {
    latest.current = v;
    setRawValue(v);
    onChange?.(v);
  };
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [remote, setRemote] = useState<Place[] | null>(null);
  const [picked, setPicked] = useState<Place | null>(null);
  const [askCountry, setAskCountry] = useState(false); // your own town: which country?

  // look the town up as you type (after a short pause)
  useEffect(() => {
    const q = value.trim();
    if (!open || q.length < 2 || picked?.label === value) return; // not for a city that was filled in for you
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      lookupCities(q, ctrl.signal)
        .then(setRemote)
        .catch(() => setRemote(null));
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [value, picked, open]);

  // typed "Pasadena, CA" and didn't pick: California or Canada? Look the town up.
  // Found in that state only: that's it. In both: they pick the country.
  const byHand = useRef(false);
  async function settle(tidy: string) {
    const region = byHand.current && hasCountry(tidy) ? couldBeRegion(tidy) : null;
    byHand.current = false;
    if (!region) return;
    const city = tidy.slice(0, -4);
    const places = await lookupCities(city, AbortSignal.timeout(4000)).catch(() => []);
    if (latest.current !== tidy) return; // changed meanwhile
    const there = places.some((p) => p.label.toLowerCase() === `${city}, ${region.country}`.toLowerCase() && p.region === region.region);
    if (!there) return;
    if (places.some((p) => p.label.toLowerCase() === tidy.toLowerCase())) {
      setValue(city);
      setAskCountry(true);
    } else setValue(`${city}, ${region.country}`);
  }

  const typed = value.trim();
  const local: Place[] = matchCities(value, 4).map((label) => ({ label }));
  // the lookup's towns after them; the first one matching a well-known city is that city
  const used = new Set<string>();
  const more = (remote ?? []).filter((r) => {
    if (!local.some((l) => l.label === r.label) || used.has(r.label)) return true;
    used.add(r.label);
    return false;
  });
  const all = [...local, ...more].slice(0, 7);
  // a region only where two towns in one country share a name
  const found = all.map((p) => (all.filter((x) => x.label === p.label).length > 1 ? p : { ...p, region: undefined }));
  const matches: Place[] = open && typed.length >= 2 ? [...found, { label: typed, other: true }] : [];

  function pick(place: Place) {
    setOpen(false);
    if (place.other) {
      const tidy = cityCountry(place.label);
      setValue(tidy);
      void settle(tidy);
      setPicked(null);
      setAskCountry(!hasCountry(tidy)); // no country yet: pick one below
      return;
    }
    byHand.current = false;
    setValue(place.label);
    setPicked(place);
    setAskCountry(false);
  }

  return (
    <div>
      <div className="relative">
        <input
          id={id}
          role="combobox"
          aria-label={title ?? "Where's it going?"}
          aria-expanded={matches.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="address-level2"
          value={value}
          placeholder="City, Country"
          onChange={(e) => {
            byHand.current = true;
            setValue(e.target.value);
            setPicked(null);
            setAskCountry(false);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() =>
            setTimeout(() => {
              setOpen(false);
              // tidy to "City, CC" when you leave the box
              const tidy = cityCountry(value);
              if (latest.current !== value) return; // picked one from the list
              if (tidy !== value) setValue(tidy);
              void settle(tidy);
            }, 120)
          }
          onKeyDown={(e) => {
            if (!matches.length) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => (a + 1) % matches.length);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => (a - 1 + matches.length) % matches.length);
            } else if (e.key === "Enter") {
              e.preventDefault();
              pick(matches[active]);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          className={className}
        />
        {matches.length > 0 && (
          <ul id={listId} role="listbox" className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto border border-line bg-dock shadow-[0_10px_24px_rgba(0,0,0,0.35)]">
            {matches.map((place, i) => (
              <li
                key={(place.other ? "other:" : "") + place.label + (place.region ?? "") + i}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(place);
                }}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-baseline justify-between gap-2 px-3 py-2 text-[11px] ${i === active ? "bg-white text-cobalt" : "text-white"} ${place.other ? "border-t border-white/15" : ""}`}
              >
                {place.other ? (
                  <span className="truncate">Not listed? Use “{place.label}”</span>
                ) : (
                  <>
                    <span className="truncate">{place.label}</span>
                    {place.region && <span className={`flex-none truncate text-[10px] ${i === active ? "text-cobalt/60" : "text-white/50"}`}>{place.region}</span>}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* your own town: the country, so shoppers can price shipping */}
      {askCountry && (
        <label className="mt-1.5 flex items-center gap-2 text-[11px] text-text">
          Country
          <select
            autoFocus
            defaultValue=""
            onChange={(e) => {
              if (!e.target.value) return;
              const city = cityCountry(value).split(",")[0].trim();
              setValue(`${city}, ${e.target.value}`);
              setAskCountry(false);
            }}
            className="h-8 flex-1 border border-line bg-transparent px-2 text-[12px] text-heading outline-none focus:border-heading md:text-[11px]"
          >
            <option value="">Pick a country</option>
            {countryList().map((c) => (
              <option key={c.code + c.name} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {!title && picked?.lat !== undefined && picked.lon !== undefined && (
        <iframe
          title={`Map of ${picked.label}`}
          src={mapUrl(picked.lat, picked.lon)}
          loading="lazy"
          className="mt-2 h-40 w-full border border-line"
        />
      )}
      {!title && <p className="pt-1.5 text-[11px] text-text/80">Full address comes later, at checkout.</p>}
    </div>
  );
}
