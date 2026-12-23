"use client";

import { useEffect, useId, useState } from "react";
import { cityCountry, matchCities } from "@/lib/cities";

type Place = { label: string; lat?: number; lon?: number; other?: boolean };

// Free worldwide city lookup (OpenStreetMap data via Photon). Fine while we
// build; for launch, swap in Google Places or Mapbox with an API key.
async function lookupCities(q: string, signal: AbortSignal): Promise<Place[]> {
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lang=en&layer=city&layer=locality&osm_tag=place`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error("lookup failed");
  const data: {
    features: { properties: { name: string; countrycode?: string }; geometry: { coordinates: [number, number] } }[];
  } = await res.json();
  const seen = new Set<string>();
  return data.features
    .map((f) => {
      const p = f.properties;
      // city and country only, never the province or state
      const label = [p.name, p.countrycode].filter(Boolean).join(", ");
      return { label, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] };
    })
    .filter((p) => (seen.has(p.label) ? false : (seen.add(p.label), true)));
}

function mapUrl(lat: number, lon: number) {
  const d = 0.08;
  const bbox = [lon - d, lat - d * 0.6, lon + d, lat + d * 0.6].join(",");
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat},${lon}`;
}

// "Where's it going?" Type a city, pick from suggestions, see it on a map.
// Only the city is asked here; the full address comes at checkout.
export function CityField({
  className,
  defaultValue = "",
  onChange,
}: {
  className: string;
  defaultValue?: string;
  onChange?: (city: string) => void; // tells the form what's in the box
}) {
  const listId = useId();
  const [value, setRawValue] = useState(() => cityCountry(defaultValue));
  const setValue = (v: string) => {
    setRawValue(v);
    onChange?.(v);
  };
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [remote, setRemote] = useState<Place[] | null>(null);
  const [picked, setPicked] = useState<Place | null>(null);

  // look the city up as you type (after a short pause)
  useEffect(() => {
    const q = value.trim();
    if (q.length < 2 || picked?.label === value) return;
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
  }, [value, picked]);

  const local: Place[] = matchCities(value).map((label) => ({ label }));
  const typed = value.trim();
  const found = open && typed.length >= 2 ? (remote?.length ? remote : local) : [];
  // Always offer "Other" so a town that isn't listed can be used as typed.
  const matches: Place[] = open && typed.length >= 2 ? [...found, { label: typed, other: true }] : [];

  function pick(place: Place) {
    setValue(place.label);
    setPicked(place);
    setOpen(false);
  }

  return (
    <div>
      <div className="relative">
        <input
          role="combobox"
          aria-label="Where's it going?"
          aria-expanded={matches.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="address-level2"
          value={value}
          placeholder="City, Country"
          onChange={(e) => {
            setValue(e.target.value);
            setPicked(null);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() =>
            setTimeout(() => {
              setOpen(false);
              // tidy to "City, CC" when you leave the box
              const tidy = cityCountry(value);
              if (tidy !== value) setValue(tidy);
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
          <ul id={listId} role="listbox" className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-[12px] border border-line bg-dock shadow-[0_10px_24px_rgba(0,0,0,0.35)]">
            {matches.map((place, i) => (
              <li
                key={(place.other ? "other:" : "") + place.label}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(place);
                }}
                onMouseEnter={() => setActive(i)}
                className={`cursor-pointer px-3 py-2.5 text-[12px] ${i === active ? "bg-white text-cobalt" : "text-white"}`}
              >
                {place.other ? <>Other: use “{place.label}”</> : place.label}
              </li>
            ))}
          </ul>
        )}
      </div>

      {picked?.lat !== undefined && picked.lon !== undefined && (
        <iframe
          title={`Map of ${picked.label}`}
          src={mapUrl(picked.lat, picked.lon)}
          loading="lazy"
          className="mt-2 h-40 w-full border border-line"
        />
      )}
      <p className="pt-1.5 text-[11px] text-text/80">
        Full address comes later, at checkout.
      </p>
    </div>
  );
}
