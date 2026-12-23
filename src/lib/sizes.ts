// Shoe sizes in US, UK and EU, from the brands' own men's charts. Brands
// differ (a US 10 is UK 9 at Nike and UK 9.5 at adidas), so a pair is only
// converted when we have its brand's chart. Anything else shows as listed.

export const UNITS = ["US", "UK", "EU"] as const;
export type Unit = (typeof UNITS)[number];
type Row = [us: string, uk: string, eu: string];

// nike.com/gb/size-fit/mens-footwear (Jordan uses the same one)
const NIKE: Row[] = [
  ["3.5", "3", "35.5"], ["4", "3.5", "36"], ["4.5", "4", "36.5"], ["5", "4.5", "37.5"], ["5.5", "5", "38"],
  ["6", "5.5", "38.5"], ["6.5", "6", "39"], ["7", "6", "40"], ["7.5", "6.5", "40.5"], ["8", "7", "41"],
  ["8.5", "7.5", "42"], ["9", "8", "42.5"], ["9.5", "8.5", "43"], ["10", "9", "44"], ["10.5", "9.5", "44.5"],
  ["11", "10", "45"], ["11.5", "10.5", "45.5"], ["12", "11", "46"], ["12.5", "11.5", "47"], ["13", "12", "47.5"],
  ["13.5", "12.5", "48"], ["14", "13", "48.5"], ["14.5", "13.5", "49"], ["15", "14", "49.5"], ["16", "15", "50.5"],
  ["17", "16", "51.5"], ["18", "17", "52.5"],
];

// adidas.com/us/help/size_charts/shoes (Yeezy uses the same one)
const ADIDAS: Row[] = [
  ["4", "3.5", "36"], ["4.5", "4", "36 2/3"], ["5", "4.5", "37 1/3"], ["5.5", "5", "38"], ["6", "5.5", "38 2/3"],
  ["6.5", "6", "39 1/3"], ["7", "6.5", "40"], ["7.5", "7", "40 2/3"], ["8", "7.5", "41 1/3"], ["8.5", "8", "42"],
  ["9", "8.5", "42 2/3"], ["9.5", "9", "43 1/3"], ["10", "9.5", "44"], ["10.5", "10", "44 2/3"], ["11", "10.5", "45 1/3"],
  ["11.5", "11", "46"], ["12", "11.5", "46 2/3"], ["12.5", "12", "47 1/3"], ["13", "12.5", "48"], ["13.5", "13", "48 2/3"],
  ["14", "13.5", "49 1/3"], ["14.5", "14", "50"], ["15", "14.5", "50 2/3"], ["16", "15", "51 1/3"], ["17", "16", "52 2/3"],
];

function chartFor(brand: string) {
  if (/\b(nike|jordan)\b/i.test(brand)) return NIKE;
  if (/\b(adidas|yeezy)\b/i.test(brand)) return ADIDAS;
  return null;
}

// The listed sizes as rows of the brand's chart, or null when even one of
// them isn't on it ("S", "US 6Y", "W 8"), so we never show a wrong match.
export function shoeSizes(item: { brand: string; worlds: string[]; sizes: string[] }): { listed: Unit; rows: Row[] } | null {
  const chart = item.worlds.some((w) => w === "sneakers" || w === "footwear") && item.sizes.length ? chartFor(item.brand) : null;
  if (!chart) return null;
  const parts = item.sizes.map((s) => /^(US|UK|EU)\s*(\d+(?:\.5| [12]\/3)?)$/i.exec(s.trim()));
  const listed = parts[0]?.[1].toUpperCase() as Unit | undefined;
  if (!listed || parts.some((p) => p?.[1].toUpperCase() !== listed)) return null;
  const at = UNITS.indexOf(listed);
  const rows = parts.map((p) => chart.filter((r) => r[at] === p![2]));
  // Nike's UK 6 is both a US 6.5 and a US 7: no single answer, so don't convert
  if (rows.some((r) => r.length !== 1)) return null;
  return { listed, rows: rows.map((r) => r[0]) };
}
