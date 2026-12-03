// Placeholder drawings until real product photos arrive.
export type ArtKind = "shoe" | "hoodie" | "bag" | "jersey" | "print" | "figure" | "watch" | "ring";

export function ProductArt({ kind, width = 92 }: { kind: ArtKind; width?: number }) {
  return (
    <svg viewBox="0 0 88 72" width={width} aria-hidden="true">
      {kind === "shoe" && (
        <g>
          <path d="M8 40c0-10 3-19 9-21 3 0 5 2 8 5 6 5 16 7 30 9 14 2 22 6 24 10v4H8z" fill="#1d1f24" />
          <path d="M8 43h71v5c0 2-1 3-3 3H11c-2 0-3-1-3-3z" fill="#fff" stroke="#c9ccd2" />
          <path d="M24 25l6 5M29 22l6 5M34 20l6 5" stroke="#9aa0aa" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M44 34c8 0 16 1 22 3" stroke="#3a3d45" strokeWidth="2.5" fill="none" />
        </g>
      )}
      {kind === "hoodie" && (
        <g>
          <path d="M30 6c6-5 22-5 28 0l14 10 9 32h-12l-1 22H20l-1-22H7l9-32z" fill="#2a2d33" />
          <path d="M34 6c3 9 17 9 20 0" stroke="#5a5f68" strokeWidth="2.5" fill="none" />
          <rect x="34" y="42" width="20" height="9" rx="2" fill="#3a3e46" />
        </g>
      )}
      {kind === "bag" && (
        <g>
          <path d="M30 24c0-14 28-14 28 0" stroke="#3b3f47" strokeWidth="4" fill="none" />
          <path d="M16 24h56l4 42H12z" fill="#8a5a3c" />
          <path d="M16 24h56l1 8H15z" fill="#734a30" />
          <rect x="38" y="36" width="12" height="7" rx="1.5" fill="#d9b25e" />
        </g>
      )}
      {kind === "jersey" && (
        <g>
          <path d="M28 6h32l18 13-8 12-8-5v42H26V26l-8 5-8-12z" fill="#3a3f4a" />
          <path d="M36 6c2 6 14 6 16 0" stroke="#fff" strokeWidth="2.5" fill="none" />
        </g>
      )}
      {kind === "print" && (
        <g>
          <rect x="18" y="6" width="52" height="60" rx="2" fill="#2a2d33" />
          <rect x="23" y="11" width="42" height="50" fill="#fff" />
          <circle cx="38" cy="30" r="9" fill="#0a1f5c" />
          <path d="M23 61l16-18 10 10 6-6 10 14z" fill="#3a3f4a" />
        </g>
      )}
      {kind === "figure" && (
        <g>
          <rect x="22" y="6" width="44" height="62" fill="#3a3f4a" />
          <rect x="27" y="11" width="34" height="46" fill="#e9edf2" />
          <circle cx="44" cy="23" r="6" fill="#2a2d33" />
          <path d="M36 52l3-20h10l3 20z" fill="#2a2d33" />
        </g>
      )}
      {kind === "watch" && (
        <g>
          <rect x="36" y="4" width="16" height="64" fill="#3a3f4a" />
          <circle cx="44" cy="36" r="17" fill="#c9ccd2" />
          <circle cx="44" cy="36" r="13" fill="#0a1f5c" />
          <path d="M44 36V27M44 36l6 3" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        </g>
      )}
      {kind === "ring" && (
        <g>
          <circle cx="44" cy="42" r="18" fill="none" stroke="#9aa0aa" strokeWidth="6" />
          <rect x="34" y="14" width="20" height="14" fill="#c9ccd2" />
        </g>
      )}
    </svg>
  );
}
