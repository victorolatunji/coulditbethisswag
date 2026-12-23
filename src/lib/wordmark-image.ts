import { WORDMARK_PARTS, WORDMARK_VIEWBOX } from "@/components/brand/Wordmark";

// The logo as an <img> source for pictures drawn on the server (link
// previews, the email logo). Drawing the SVG directly there drops the
// letter shifts that keep the wordmark tight, so it came out spaced; as an
// image the shifts are kept.
export function wordmarkSrc(letters = "#FFFFFF", mark = "#A7AEBB") {
  const paths = WORDMARK_PARTS.map(
    (p) => `<path fill="${p.mark ? mark : letters}"${p.dx ? ` transform="translate(${p.dx} 0)"` : ""} d="${p.d}"/>`,
  ).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${WORDMARK_VIEWBOX}">${paths}</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

export const WORDMARK_RATIO = 128.9 / 724; // height ÷ width
