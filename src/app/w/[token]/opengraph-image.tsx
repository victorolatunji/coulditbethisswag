import { ImageResponse } from "next/og";
import type { Sharp } from "sharp";
import BrandImage from "@/app/opengraph-image";
import { getSharedWishlist } from "@/lib/items-server";
import { WORDMARK_RATIO, wordmarkSrc } from "@/lib/wordmark-image";

// The picture shown when a wishlist link is sent (WhatsApp, iMessage, X…):
// up to four of its pieces on cobalt, whose list it is, and the wordmark.
// An empty list, a stopped link or any trouble gives the site's own picture.
export const alt = "A wishlist on CouldItBeThis";
export const size = { width: 1200, height: 630 };
export const contentType = "image/jpeg";

// room for each piece, by how many there are. One or two stand big beside the
// words, three or four in a row above them.
const ROOM = [
  { width: 500, height: 480 },
  { width: 290, height: 480 },
  { width: 330, height: 290 },
  { width: 250, height: 290 },
];
type Room = (typeof ROOM)[number];
const EDGE = 3; // the thin light outline, like on the site (.cut-out in globals.css)
const WORDMARK = 300;

// always drawn again: the list changes, and a stopped link shows nothing
const FRESH = "public, max-age=0, must-revalidate";

export default async function WishlistImage({ params }: { params: Promise<{ token: string }> }) {
  return (await draw((await params).token).catch(() => null)) ?? brand();
}

async function brand() {
  const image = await BrandImage();
  return new Response(await image.arrayBuffer(), { headers: { "Content-Type": "image/png", "Cache-Control": FRESH } });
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
  const beside = photos.length < 3;
  // as big as fits: its longest word on one line beside the pieces, or all of it under them
  const longest = beside ? Math.max(...title.split(" ").map((w) => w.length)) : title.length;
  const fontSize = Math.min(68, Math.floor((beside ? 430 : 1060) / (longest * 0.6)));
  const row = (
    <div style={{ display: "flex", alignItems: beside ? "center" : "flex-end", justifyContent: beside ? "flex-end" : "space-between", height: room.height + 2 * EDGE, gap: 24 }}>
      {pieces.map((p, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={i} src={p.src} width={p.width} height={p.height} alt="" />
      ))}
    </div>
  );
  const wordmark = (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={wordmarkSrc()} width={WORDMARK} height={Math.round(WORDMARK * WORDMARK_RATIO)} alt="" />
  );
  const heading = <div style={{ display: "flex", fontSize, lineHeight: 1.1, color: "#FFFFFF" }}>{title}</div>;
  const total = <div style={{ display: "flex", fontSize: 32, color: "#A7AEBB" }}>{count}</div>;
  const page = { width: "100%", height: "100%", display: "flex", justifyContent: "space-between", padding: "64px 70px 56px", background: "#0A1F5C" } as const;
  const drawn = new ImageResponse(
    beside ? (
      <div style={{ ...page, alignItems: "center" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 430, height: "100%" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {heading}
            {total}
          </div>
          {wordmark}
        </div>
        {row}
      </div>
    ) : (
      <div style={{ ...page, flexDirection: "column" }}>
        {row}
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {heading}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            {total}
            {wordmark}
          </div>
        </div>
      </div>
    ),
    size,
  );
  // a JPG is far lighter, and WhatsApp skips heavy pictures
  const jpg = await sharp(Buffer.from(await drawn.arrayBuffer())).jpeg({ quality: 84 }).toBuffer();
  return new Response(new Uint8Array(jpg), { headers: { "Content-Type": contentType, "Cache-Control": FRESH } });
}

// A photo made small, its empty edges cut away, with a thin light outline.
// (Saved again as PNG: the drawing above can't read WebP.)
async function cutOut(sharp: (input: Buffer | Uint8Array, options?: object) => Sharp, url: string, room: Room) {
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(String(res.status));
  const photo = Buffer.from(await res.arrayBuffer());
  const { isOpaque } = await sharp(photo).stats();
  const fit = { ...room, fit: "inside" as const };
  if (isOpaque) {
    const { data, info } = await sharp(photo).rotate().resize(fit).png().toBuffer({ resolveWithObject: true });
    return { src: dataUrl(data), width: info.width, height: info.height };
  }
  const clear = { r: 0, g: 0, b: 0, alpha: 0 };
  const trimmed = await sharp(photo).ensureAlpha().trim({ background: clear, threshold: 10 }).png().toBuffer();
  const { data, info } = await sharp(trimmed)
    .resize(fit)
    .extend({ top: EDGE, bottom: EDGE, left: EDGE, right: EDGE, background: clear })
    .png()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  // (in sharp, erode is the one that makes light areas grow)
  const shape = await sharp(data).extractChannel("alpha").erode(EDGE - 1).toColourspace("b-w").raw().toBuffer();
  const outline = Buffer.alloc(width * height * 4, 255);
  for (let i = 0; i < shape.length; i++) outline[i * 4 + 3] = shape[i];
  const done = await sharp(outline, { raw: { width, height, channels: 4 } })
    .composite([{ input: data }])
    .png()
    .toBuffer();
  return { src: dataUrl(done), width, height };
}

const dataUrl = (png: Buffer) => `data:image/png;base64,${png.toString("base64")}`;
