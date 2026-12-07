import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Analytics } from "@vercel/analytics/next";
import { cv } from "@/data/cv";
import "./globals.css";

const display = localFont({
  src: [
    { path: "./fonts/fredoka-latin-600-normal.woff2", weight: "600" },
    { path: "./fonts/fredoka-latin-700-normal.woff2", weight: "700" },
  ],
  variable: "--nf-display",
  display: "swap",
});

const body = localFont({
  src: [
    { path: "./fonts/outfit-latin-400-normal.woff2", weight: "400" },
    { path: "./fonts/outfit-latin-600-normal.woff2", weight: "600" },
    { path: "./fonts/outfit-latin-800-normal.woff2", weight: "800" },
  ],
  variable: "--nf-body",
  display: "swap",
});

/** URL pública: en Vercel se detecta sola; en local usa localhost. */
const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

const { profile } = cv;
const description = `${profile.headline}. Más de ${profile.yearsOfExperience} años de experiencia. Recorre mi CV conduciendo por un mundo 3D o consulta la versión clásica.`;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: `${profile.name} · ${profile.headline}`, template: `%s · ${profile.shortName}` },
  description,
  authors: [{ name: profile.name }],
  keywords: ["desarrollador full stack", "Next.js", "Angular", ".NET", "C#", "SQL Server", "React", "portafolio", "Chiapas", "México"],
  openGraph: {
    type: "profile",
    locale: "es_MX",
    title: `${profile.name} — CV interactivo 3D`,
    description,
    siteName: profile.shortName,
  },
  twitter: { card: "summary_large_image", title: `${profile.name} — CV interactivo 3D`, description },
  alternates: { canonical: "/" },
  // "Agregar a inicio" en iPhone: abre sin barras del navegador.
  appleWebApp: { capable: true, title: "CV 3D Luis", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#120f1d",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${display.variable} ${body.variable}`}>
      <body>
        {children}
        {/* Visitas, dispositivos y páginas (panel "Analytics" del proyecto en Vercel). */}
        <Analytics />
      </body>
    </html>
  );
}
