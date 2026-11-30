import type { Metadata } from "next";
import LabGallery from "@/components/lab/LabGallery";

export const metadata: Metadata = {
  title: "Laboratorio",
  description: "Demos en vivo: landing con GSAP, invitación web, dashboard con Tailwind, código C#/SQL/NestJS/Angular y arquitectura multi-tenant animada.",
  alternates: { canonical: "/lab" },
};

export default function LabPage() {
  return <LabGallery />;
}
