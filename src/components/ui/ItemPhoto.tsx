"use client";

import Image from "next/image";
import { useState } from "react";

// An item's photo, straight on the page: no card behind it, just a thin
// outline that follows its shape (see .cut-out in globals.css). Never cut
// off. The box gives the size.
// `px`: about how wide it shows. Only a small copy is downloaded, so long
// lists stay light on phones.
export function ItemPhoto({ src, alt = "", px, className = "" }: { src: string | undefined; alt?: string; px: number; className?: string }) {
  const [direct, setDirect] = useState(false); // the small copy failed: use the photo itself
  if (!src) return null;
  return (
    <Image
      src={src}
      alt={alt}
      width={px}
      height={px}
      unoptimized={direct}
      onError={() => setDirect(true)}
      className={`cut-out object-contain ${className}`}
    />
  );
}
