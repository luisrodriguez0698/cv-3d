import type { Metadata } from "next";
import SaasLanding from "@/components/lab/SaasLanding";

export const metadata: Metadata = {
  title: "Demo · Landing SaaS",
  description: "Landing de producto SaaS ficticio con dashboard flotante, bento con foco luminoso, precios animados y FAQ. Next.js, Tailwind y GSAP.",
  alternates: { canonical: "/lab/landing-saas" },
};

export default function Page() {
  return <SaasLanding />;
}
