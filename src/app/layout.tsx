import type { Metadata } from "next";
import { Fraunces, Inter } from "next/font/google";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
  weight: ["300", "400", "500", "600"],
  style: ["normal", "italic"],
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
  weight: ["300", "400", "500", "600"],
});

const siteUrl = "https://emmaluxe.in";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Emma Luxe | Northeast India's Premier Luxury Furniture Showroom, Guwahati",
    template: "%s | Emma Luxe",
  },
  description:
    "Emma Luxe is Northeast India's premier luxury furniture destination — a curated showroom of imported, designer-grade furniture and bespoke interiors in Guwahati, Assam. Furniture that defines luxury.",
  keywords: [
    "luxury furniture Guwahati",
    "luxury furniture Assam",
    "luxury furniture Northeast India",
    "designer furniture showroom Guwahati",
    "imported furniture Guwahati",
    "bespoke interiors Guwahati",
    "Emma Luxe",
  ],
  authors: [{ name: "Emma Luxe" }],
  openGraph: {
    title: "Emma Luxe | Furniture That Defines Luxury",
    description:
      "Northeast India's premier luxury furniture showroom — curated, imported, designer-grade furniture and bespoke interiors in Guwahati, Assam.",
    url: siteUrl,
    siteName: "Emma Luxe",
    locale: "en_IN",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Emma Luxe | Furniture That Defines Luxury",
    description:
      "Northeast India's premier luxury furniture showroom in Guwahati, Assam.",
  },
  icons: {
    icon: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${fraunces.variable} ${inter.variable}`}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
