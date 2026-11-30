import type { Metadata } from "next";
import ErpDashboard from "@/components/lab/ErpDashboard";

export const metadata: Metadata = {
  title: "Demo · Dashboard ERP",
  description: "Dashboard administrativo con Tailwind: KPIs, gráficas SVG interactivas, tabla filtrable, estados accesibles y modo oscuro.",
  alternates: { canonical: "/lab/dashboard" },
};

export default function Page() {
  return <ErpDashboard />;
}
