import { QUESTION_MARK_HEIGHT, QUESTION_MARK_PATH, QUESTION_MARK_WIDTH } from "@/components/brand/Wordmark";

// The "?" logo as an SVG file. One drawing for every icon; only the colours
// differ: blue is the main app and the brand, white the shopper app, black admin.
//   flat          very small sizes: browser tabs
//   silver edge   the app icons, notifications and the email picture. The rim
//                 and the soft shadow blend into each app's own background.
const LOOKS = {
  blue: { back: "#0A1F5C", mark: "#FFFFFF", rim: ["#0A1F5C", "#53618C", "#1A2D66", "#7F8AAA"], shadow: 0.2 },
  white: { back: "#FFFFFF", mark: "#0A1F5C", rim: ["#FFFFFF", "#B4BECE", "#EEF1F6", "#8996AC"], shadow: 0.32 },
  black: { back: "#0E0F1A", mark: "#FFFFFF", rim: ["#0F0F1A", "#56565E", "#1E1E29", "#818187"], shadow: 0.2 },
};
export type LogoLook = keyof typeof LOOKS;

const SHARE = 0.56; // how much of the height the "?" takes
const RIM = 34; // the silver edge's thickness, in the drawing's own units

function svg(size: number, back: string, inside: string, defs = "") {
  const scale = (size * SHARE) / QUESTION_MARK_HEIGHT;
  const x = (size - QUESTION_MARK_WIDTH * scale) / 2;
  const y = (size - QUESTION_MARK_HEIGHT * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">${defs}<rect width="${size}" height="${size}" fill="${back}"/><g transform="translate(${x} ${y}) scale(${scale})">${inside}</g></svg>`;
}

export function logoSvg(look: LogoLook = "blue") {
  const { back, mark } = LOOKS[look];
  return svg(100, back, `<path fill="${mark}" d="${QUESTION_MARK_PATH}"/>`);
}

export function silverLogoSvg(size: number, look: LogoLook = "blue") {
  const { back, mark, rim, shadow } = LOOKS[look];
  const path = (attributes: string) => `<path d="${QUESTION_MARK_PATH}" ${attributes}/>`;
  const stops = ["0", "0.38", "0.62", "1"].map((at, i) => `<stop offset="${at}" stop-color="${rim[i]}"/>`).join("");
  const defs = `<defs><linearGradient id="rim" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${QUESTION_MARK_WIDTH}" y2="${QUESTION_MARK_HEIGHT}">${stops}</linearGradient><filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="37.1"/></filter><mask id="inner" maskUnits="userSpaceOnUse" x="-50" y="-50" width="1030" height="1875">${path(`fill="#fff" stroke="#000" stroke-width="${RIM * 2}"`)}</mask></defs>`;
  return svg(
    size,
    back,
    path(`transform="translate(0 49.5)" fill="${mark}" opacity="${shadow}" filter="url(#soft)"`) + path('fill="url(#rim)"') + `<g mask="url(#inner)">${path(`fill="${mark}"`)}</g>`,
    defs,
  );
}
