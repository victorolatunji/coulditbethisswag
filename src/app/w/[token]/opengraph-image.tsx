import { ImageResponse } from "next/og";
import type Sharp from "sharp";
import BrandImage from "@/app/opengraph-image";
import { getSharedWishlist } from "@/lib/items-server";
import { WORDMARK_RATIO, wordmarkSrc } from "@/lib/wordmark-image";

// The picture shown when a wishlist link is sent (WhatsApp, iMessage, X…):
// up to four of its pieces in a row on cobalt, with small words under them:
// whose list it is, how many pieces, and the wordmark. Some apps cut out the
// middle square (630 x 630), so everything stays inside it.
// An empty list, a stopped link or any trouble gives the site's own picture.
export const alt = "A wishlist on CouldItBeThis";
export const size = { width: 1200, height: 630 };
export const contentType = "image/jpeg";

// room for each piece, by how many there are
const ROOM = [
  { width: 380, height: 236 },
  { width: 250, height: 220 },
  { width: 170, height: 190 },
  { width: 122, height: 160 },
];
type Room = (typeof ROOM)[number];
const EDGE = 3; // the thin light outline, like on the site (.cut-out in globals.css)
const WORDMARK = 158;
const WIDE = 580; // the most the row or the words may take, inside the square
const GAP = 30; // between pieces
const MIDDLE = 235; // the height the pieces are centred on

// WhatsApp only waits a moment for a picture. So it's drawn as quickly as we
// can, and kept ready for two minutes: tapping Share asks for it first
// (ShareWishlist.tsx), before the link is sent. The site's own picture isn't kept.
const KEEP = "public, max-age=0, s-maxage=120";
const FRESH = "public, max-age=0, must-revalidate";

export default async function WishlistImage({ params }: { params: Promise<{ token: string }> }) {
  return (await draw((await params).token).catch(() => null)) ?? brand();
}

const answer = (picture: Uint8Array<ArrayBuffer>, type: string, cache: string) =>
  new Response(picture, { headers: { "Content-Type": type, "Cache-Control": cache } });

async function brand() {
  const png = new Uint8Array(await (await BrandImage()).arrayBuffer());
  try {
    const { default: sharp } = await import("sharp");
    return answer(new Uint8Array(await sharp(png).jpeg({ quality: 84 }).toBuffer()), contentType, FRESH); // the type the page promises
  } catch {
    return answer(png, "image/png", FRESH);
  }
}

async function draw(token: string) {
  const list = await getSharedWishlist(token);
  if (!list?.items.length) return null;
  const { default: sharp } = await import("sharp");

  // one photo that won't load doesn't spoil the picture
  const photos = list.items.slice(0, 4).map((i) => i.photos[0]);
  const room = ROOM[photos.length - 1];
  const tries = await Promise.all(photos.map((url) => cutOut(sharp, url, room).catch(() => null)));
  const pieces = tries.filter((p) => p !== null);
  if (!pieces.length) return null;

  const title = list.name ? `${list.name}'s wishlist` : "A wishlist";
  const count = `${list.items.length} ${list.items.length === 1 ? "piece" : "pieces"}`;
  // a long name gets smaller, and a very long one ends in …
  const fontSize = Math.max(18, Math.min(28, Math.floor(WIDE / (title.length * 0.6))));
  const drawn = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", paddingTop: 366, background: "#0A1F5C" }}>
        <div style={{ display: "flex", height: 36, alignItems: "center" }}>
          <div style={{ display: "block", maxWidth: WIDE, fontSize, color: "#FFFFFF", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{title}</div>
        </div>
        <div style={{ display: "flex", marginTop: 4, fontSize: 18, color: "#A7AEBB" }}>{count}</div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={wordmarkSrc()} width={WORDMARK} height={Math.round(WORDMARK * WORDMARK_RATIO)} alt="" style={{ position: "absolute", top: 480, left: (size.width - WORDMARK) / 2 }} />
      </div>
    ),
    size,
  );
  // the pieces go on top of the words' picture, in a row in the middle
  const used = pieces.reduce((sum, p) => sum + p.width, 0) + GAP * (pieces.length - 1);
  let left = Math.round((size.width - used) / 2);
  const placed = pieces.map((p) => {
    const at = { input: p.data, raw: { width: p.width, height: p.height, channels: 4 as const }, left, top: Math.round(MIDDLE - p.height / 2) };
    left += p.width + GAP;
    return at;
  });
  // a JPG is far lighter, and WhatsApp skips heavy pictures
  const jpg = await sharp(Buffer.from(await drawn.arrayBuffer())).composite(placed).jpeg({ quality: 88 }).toBuffer();
  return answer(new Uint8Array(jpg), contentType, KEEP);
}

// A photo made small, its empty edges cut away, with a thin light outline.
// Made small first, and never saved in between: that's what makes it quick.
async function cutOut(sharp: typeof Sharp, url: string, room: Room) {
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(2500) });
  if (!res.ok) throw new Error(String(res.status));
  const inside = { width: room.width - 2 * EDGE, height: room.height - 2 * EDGE, fit: "inside" as const };
  const small = await sharp(await res.arrayBuffer())
    .rotate()
    .resize({ width: room.width * 2, height: room.height * 2, fit: "inside", withoutEnlargement: true })
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  // where the piece is, and whether the photo has a background
  const { width: w, height: h } = small.info;
  let [x1, y1, x2, y2, clear] = [w, h, -1, -1, false];
  for (let y = 0, i = 3; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const alpha = small.data[i];
      if (alpha < 250) clear = true;
      if (alpha <= 10) continue;
      if (x < x1) x1 = x;
      if (x > x2) x2 = x;
      if (y < y1) y1 = y;
      if (y > y2) y2 = y;
    }
  }
  if (x2 < 0) throw new Error("an empty photo");

  const piece = await sharp(small.data, { raw: { width: w, height: h, channels: 4 } })
    .extract({ left: x1, top: y1, width: x2 - x1 + 1, height: y2 - y1 + 1 })
    .resize(inside)
    .extend({ top: EDGE, bottom: EDGE, left: EDGE, right: EDGE, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = piece.info;
  if (!clear) return { data: piece.data, width, height };

  // (in sharp, erode is the one that makes light areas grow)
  const raw = { width, height, channels: 4 as const };
  const shape = await sharp(piece.data, { raw }).extractChannel("alpha").erode(EDGE - 1).toColourspace("b-w").raw().toBuffer();
  const outline = Buffer.alloc(width * height * 4, 255);
  for (let i = 0; i < shape.length; i++) outline[i * 4 + 3] = shape[i];
  const data = await sharp(outline, { raw }).composite([{ input: piece.data, raw }]).raw().toBuffer();
  return { data, width, height };
}
