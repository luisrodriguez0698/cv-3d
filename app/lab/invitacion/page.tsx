import type { Metadata } from "next";
import WeddingInvite from "@/components/lab/WeddingInvite";

export const metadata: Metadata = {
  title: "Demo · Invitación web",
  description: "Invitación de boda interactiva: sobre animado, cuenta regresiva, itinerario y confirmación de asistencia con validación.",
  alternates: { canonical: "/lab/invitacion" },
};

export default function Page() {
  return <WeddingInvite />;
}
