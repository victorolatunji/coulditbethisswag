import type { Metadata, Viewport } from "next";
import { Anton, Inter } from "next/font/google";
import "./globals.css";

const anton = Anton({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-anton",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "CouldItBeThisSWAG",
    template: "%s · CouldItBeThisSWAG",
  },
  description:
    "You name it, we find it. Vetted personal shoppers source, authenticate and deliver luxury, streetwear, rare collabs and sports pieces worldwide.",
  applicationName: "CouldItBeThisSWAG",
  appleWebApp: {
    capable: true,
    title: "SWAG?",
    statusBarStyle: "black-translucent",
  },
};

// Browser bar colour follows the device's light/dark setting.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0A1F5C" },
    { media: "(prefers-color-scheme: dark)", color: "#0E0F1A" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${anton.variable} ${inter.variable} antialiased`}>
      <body className="min-h-dvh bg-bg text-text">{children}</body>
    </html>
  );
}
