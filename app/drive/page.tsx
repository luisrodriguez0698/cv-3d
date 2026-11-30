import type { Metadata } from "next";
import DriveClient from "@/components/world/DriveClient";

export const metadata: Metadata = {
  title: "Conducir",
  description: "Recorre mi CV conduciendo un coche por una isla 3D: proyectos, experiencia, trayectoria, skills y contacto.",
  alternates: { canonical: "/drive" },
};

export default function DrivePage() {
  return <DriveClient />;
}
