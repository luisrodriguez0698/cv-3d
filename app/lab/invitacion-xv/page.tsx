import type { Metadata } from "next";
import QuinceInvite from "@/components/lab/QuinceInvite";

export const metadata: Metadata = {
  title: "Demo · Invitación XV años",
  description: "Invitación de XV años ficticia: telón animado, caja de música, galería, padrinos, agregar al calendario y confirmación por WhatsApp.",
  alternates: { canonical: "/lab/invitacion-xv" },
};

export default function Page() {
  return <QuinceInvite />;
}
