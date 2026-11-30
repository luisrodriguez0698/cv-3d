import type { Metadata } from "next";
import CafeLanding from "@/components/lab/CafeLanding";

export const metadata: Metadata = {
  title: "Demo · Landing premium",
  description: "Landing de marca ficticia con Next.js, Tailwind y GSAP ScrollTrigger: parallax, texto dividido, scroll horizontal y microinteracciones.",
  alternates: { canonical: "/lab/landing" },
};

export default function Page() {
  return <CafeLanding />;
}
