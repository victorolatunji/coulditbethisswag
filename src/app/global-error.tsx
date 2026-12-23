"use client";

import { Anton, Inter } from "next/font/google";
import { ErrorScreen } from "@/components/ui/ErrorScreen";
import "./globals.css";

// When even the layout breaks. This replaces the whole document, so it
// brings its own styles and fonts (the same ones as layout.tsx).
const anton = Anton({ weight: "400", subsets: ["latin"], variable: "--font-anton", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export default function GlobalError({ error }: { error: unknown }) {
  return (
    <html lang="en" className={`${anton.variable} ${inter.variable} antialiased`}>
      <body className="min-h-dvh bg-bg text-text">
        <title>That didn&apos;t load · CouldItBeThis</title>
        <ErrorScreen error={error} />
      </body>
    </html>
  );
}
