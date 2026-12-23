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
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icons/192", sizes: "192x192", type: "image/png" },
      { src: "/icons/512", sizes: "512x512", type: "image/png" },
      { src: "/icons/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
