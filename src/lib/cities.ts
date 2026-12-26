// Cities offered as you type in "Deliver to". A starter list of major
// cities; swap for a places service (e.g. Google Places) when we go live.
export const CITIES = [
  "Toronto, CA", "Montreal, CA", "Vancouver, CA", "Calgary, CA", "Ottawa, CA", "Edmonton, CA", "Mississauga, CA", "Winnipeg, CA",
  "New York, US", "Los Angeles, US", "Chicago, US", "Houston, US", "Miami, US", "Atlanta, US", "San Francisco, US", "Seattle, US",
  "Boston, US", "Washington DC, US", "Dallas, US", "Philadelphia, US", "Las Vegas, US", "Detroit, US", "Phoenix, US", "Portland, US",
  "Mexico City, MX", "São Paulo, BR", "Rio de Janeiro, BR", "Buenos Aires, AR", "Bogotá, CO", "Lima, PE", "Santiago, CL",
  "London, UK", "Manchester, UK", "Birmingham, UK", "Glasgow, UK", "Edinburgh, UK", "Liverpool, UK", "Dublin, IE",
  "Paris, FR", "Lyon, FR", "Marseille, FR", "Berlin, DE", "Munich, DE", "Hamburg, DE", "Frankfurt, DE", "Amsterdam, NL",
  "Rotterdam, NL", "Brussels, BE", "Antwerp, BE", "Madrid, ES", "Barcelona, ES", "Lisbon, PT", "Porto, PT", "Milan, IT",
  "Rome, IT", "Florence, IT", "Zurich, CH", "Geneva, CH", "Vienna, AT", "Copenhagen, DK", "Stockholm, SE", "Oslo, NO",
  "Helsinki, FI", "Warsaw, PL", "Prague, CZ", "Budapest, HU", "Athens, GR", "Istanbul, TR",
  "Lagos, NG", "Abuja, NG", "Port Harcourt, NG", "Ibadan, NG", "Accra, GH", "Nairobi, KE", "Johannesburg, ZA", "Cape Town, ZA",
  "Cairo, EG", "Casablanca, MA", "Kigali, RW", "Addis Ababa, ET",
  "Dubai, AE", "Abu Dhabi, AE", "Doha, QA", "Riyadh, SA", "Jeddah, SA", "Tel Aviv, IL",
  "Tokyo, JP", "Osaka, JP", "Kyoto, JP", "Seoul, KR", "Busan, KR", "Shanghai, CN", "Beijing, CN", "Shenzhen, CN",
  "Hong Kong, HK", "Taipei, TW", "Singapore, SG", "Bangkok, TH", "Kuala Lumpur, MY", "Jakarta, ID", "Manila, PH",
  "Ho Chi Minh City, VN", "Mumbai, IN", "Delhi, IN", "Bangalore, IN",
  "Sydney, AU", "Melbourne, AU", "Brisbane, AU", "Perth, AU", "Auckland, NZ",
];

// Best matches first: city names that start with what you typed,
// then any that contain it.
export function matchCities(query: string, limit = 6) {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const starts = CITIES.filter((c) => c.toLowerCase().startsWith(q));
  const contains = CITIES.filter((c) => !starts.includes(c) && c.toLowerCase().includes(q));
  return [...starts, ...contains].slice(0, limit);
}

// The UK goes by "UK" here (its official code is GB), everywhere we show it.
export const ukCode = (code: string) => (code.toUpperCase() === "GB" ? "UK" : code.toUpperCase());

// Every country, by name, for when a town isn't found and you pick it yourself.
let countries: { code: string; name: string }[] | null = null;
export function countryList() {
  if (countries) return countries;
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  const skip = new Set(["EU", "EZ", "UN", "QO", "XA", "XB", "ZZ", "AA", "QM", "QN", "QP", "QQ", "QR", "QS", "QT", "QU", "QV", "QW", "QX", "QY", "QZ", "XK"]);
  const out: { code: string; name: string }[] = [];
  for (let i = 0; i < 26; i++)
    for (let j = 0; j < 26; j++) {
      const code = String.fromCharCode(65 + i, 65 + j);
      const name = names.of(code);
      if (name && name !== code && !skip.has(code) && !/^X[A-Z]$/.test(code)) out.push({ code: ukCode(code), name });
    }
  countries = out.sort((a, b) => a.name.localeCompare(b.name));
  return countries;
}

// Locations are always "City, CC": the city and the two-letter country code.
// Anything in between (a province or state) is dropped, and a country
// typed in full ("Canada", "united kingdom") becomes its code ("CA", "GB").
// Two letters can also be a province or state: "Toronto, ON", "Denver, CO".
// These ones no country uses, so they say which country it is.
const REGION_ONLY = new Map(
  [
    ["CA", "ON QC BC AB MB NB NS"],
    ["US", "NY NJ NV NH TX WA OH MI OR UT WI CT DC IA KS ND NM OK RI WV WY HI AK FL VT"],
  ].flatMap(([country, codes]) => codes.split(" ").map((c) => [c, country] as const)),
);
// These are a country too: "CA" is California and Canada.
const EITHER: Record<string, { country: string; region: string }> = {
  ...Object.fromEntries(
    Object.entries({
      AL: "Alabama", AR: "Arkansas", AZ: "Arizona", CA: "California", CO: "Colorado", DE: "Delaware", GA: "Georgia", ID: "Idaho", IL: "Illinois",
      IN: "Indiana", KY: "Kentucky", LA: "Louisiana", MA: "Massachusetts", MD: "Maryland", ME: "Maine", MN: "Minnesota", MO: "Missouri",
      MS: "Mississippi", MT: "Montana", NC: "North Carolina", NE: "Nebraska", PA: "Pennsylvania", SC: "South Carolina", SD: "South Dakota",
      TN: "Tennessee", VA: "Virginia",
    }).map(([code, region]) => [code, { country: "US", region }]),
  ),
  ...Object.fromEntries(
    Object.entries({ NL: "Newfoundland and Labrador", PE: "Prince Edward Island", SK: "Saskatchewan", YT: "Yukon", NU: "Nunavut" }).map(([code, region]) => [code, { country: "CA", region }]),
  ),
};
// the state or province a "City, CC" could also mean, to look it up (CityField)
export const couldBeRegion = (value: string) => EITHER[value.slice(-2)] ?? null;

let countryCodes: Map<string, string> | null = null;
function codeFor(country: string): string | null {
  const c = country.trim();
  if (/^[a-z]{2}$/i.test(c)) {
    const code = ukCode(c);
    return REGION_ONLY.get(code) ?? (countryList().some((x) => x.code === code) ? code : null);
  }
  if (!countryCodes) {
    countryCodes = new Map();
    const names = new Intl.DisplayNames(["en"], { type: "region" });
    const A = 65;
    for (let i = 0; i < 26; i++)
      for (let j = 0; j < 26; j++) {
        const code = String.fromCharCode(A + i, A + j);
        const name = names.of(code);
        if (name && name !== code) countryCodes.set(name.toLowerCase(), ukCode(code));
      }
    // common short names
    for (const [n, code] of [["usa", "US"], ["america", "US"], ["united states of america", "US"], ["uk", "UK"], ["england", "UK"], ["scotland", "UK"], ["wales", "UK"], ["northern ireland", "UK"], ["great britain", "UK"], ["britain", "UK"], ["uae", "AE"], ["south korea", "KR"], ["korea", "KR"], ["russia", "RU"], ["holland", "NL"]] as const)
      countryCodes.set(n, code);
  }
  return countryCodes.get(c.toLowerCase().replace(/\./g, "")) ?? null;
}

export function cityCountry(value: string): string {
  const parts = value.split(",").map((p) => p.trim()).filter(Boolean);
  // "lagos" -> "Lagos" (only fixes an all-lowercase city)
  const city = parts[0] && parts[0] === parts[0].toLowerCase() ? parts[0].replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase()) : (parts[0] ?? "");
  if (parts.length < 2) return city;
  const last = parts[parts.length - 1];
  const code = codeFor(last);
  // "Los Angeles, CA": a well-known city of that state's country, not of Canada
  const region = code && EITHER[code];
  if (region && CITIES.includes(`${city}, ${region.country}`) && !CITIES.includes(`${city}, ${code}`)) return `${city}, ${region.country}`;
  // two letters no country has ("Springfield, ZZ"): only the city, so they pick one
  return code ? `${city}, ${code}` : /^[a-z]{2}$/i.test(last) ? city : `${city}, ${last}`;
}
