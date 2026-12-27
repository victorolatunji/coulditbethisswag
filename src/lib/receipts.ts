import { CURRENCIES } from "@/lib/catalog";

// Receipts: proof of what the shopper paid, sent before a deal moves to
// Checked. The database checks all of it too
// (supabase/migrations/20261224080000_receipts.sql).

export type Bought = "store" | "online" | "private";
export const BOUGHT: { id: Bought; label: string }[] = [
  { id: "store", label: "In a store" },
  { id: "online", label: "Online" },
  { id: "private", label: "Private seller" },
];

// the currencies shoppers quote in, and others they may pay in
export const PAID_CURRENCIES = [...CURRENCIES.map((c) => c.code), "AED", "BRL", "CHF", "CNY", "DKK", "GHS", "HKD", "INR", "KRW", "MXN", "NOK", "NZD", "SEK", "SGD", "THB", "TRY", "ZAR"];

export const MAX_FILES = 6;
export const FILE_MAX_MB = 10; // what the private folder takes

// what the shopper took or chose. `live`: straight from the camera in the app
export type ReceiptFile = {
  id: string;
  kind: "receipt" | "piece";
  live: boolean;
  blob: Blob;
  type: string;
  hash: string | null;
  mark: string | null;
  url: string | null; // to show it (not for PDFs)
};

// null where the browser has none (a phone on the test app over Wi-Fi)
export async function hashOf(blob: Blob) {
  if (!crypto.subtle) return null;
  const d = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Editing apps and AI image tools often leave their name inside a file.
// Finding one is only a sign to look closer: a plain crop can leave one too,
// and most fakes leave nothing.
const MARKS: [RegExp, string][] = [
  [/trainedAlgorithmicMedia|Made with Google AI/i, "AI image marker"],
  [/OpenAI|ChatGPT|DALL[·-]E|Midjourney|Stable Diffusion|Adobe Firefly/, "AI image tool"],
  [/Adobe Photoshop (?:CC|CS|Lightroom|Express|\d)/, "Photoshop"],
  [/\bCanva\b/, "Canva"],
  [/\bGIMP \d/, "GIMP"],
  [/\bPicsArt\b/i, "Picsart"],
  [/\bPhotopea\b/, "Photopea"],
];
export async function markIn(blob: Blob) {
  const text = new TextDecoder("latin1").decode(await blob.arrayBuffer());
  return MARKS.find(([re]) => re.test(text))?.[1] ?? null;
}

// more than 5% higher or lower than the quote (the same rule as send_receipt).
// Another currency can't be compared.
export function offQuote(paid: number, paidCurrency: string, quoted: number, quotedCurrency: string) {
  return paidCurrency === quotedCurrency && Math.abs(paid - quoted) > quoted * 0.05 + 0.001;
}

// how far the price paid is from the quoted one, in %, when they compare
export function gap(paid: number, paidCurrency: string, quoted: number, quotedCurrency: string) {
  if (paidCurrency !== quotedCurrency || quoted <= 0) return null;
  return Math.round(((paid - quoted) / quoted) * 1000) / 10;
}
