import type { Metadata } from "next";
import ResortLanding from "@/components/lab/ResortLanding";

export const metadata: Metadata = {
  title: "Demo · Landing resort",
  description: "Landing de lujo para un resort ficticio en la selva: reveal editorial, buscador de disponibilidad, carrusel de suites y experiencias apiladas. Next.js y GSAP.",
  alternates: { canonical: "/lab/landing-resort" },
};

export default function Page() {
  return <ResortLanding />;
}
