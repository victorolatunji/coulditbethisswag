import type { MetadataRoute } from "next";

// Makes the site installable as an app (PWA) from the phone's browser.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", // the shopper side is its own app: shopper.webmanifest
    name: "CouldItBeThis",
    short_name: "CouldItBeThis", // under the home screen icon
    description: "You name the SWAG, we find it.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0A1F5C",
    theme_color: "#0A1F5C",
    // one icon for all three apps (lib/logo.ts). If the drawing ever changes,
    // give the files new names: phones and browsers keep the old ones.
    icons: [
      { src: "/icons/logo-192", sizes: "192x192", type: "image/png" },
      { src: "/icons/logo-512", sizes: "512x512", type: "image/png" },
      { src: "/icons/logo-512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
