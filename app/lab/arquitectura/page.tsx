import type { Metadata } from "next";
import ArchitectureDemo from "@/components/lab/ArchitectureDemo";

export const metadata: Metadata = {
  title: "Demo · Arquitectura y datos",
  description: "Recorrido animado de una petición en una plataforma multi-tenant (Angular, .NET, NestJS, SQL Server) y modelo entidad-relación interactivo.",
  alternates: { canonical: "/lab/arquitectura" },
};

export default function Page() {
  return <ArchitectureDemo />;
}
