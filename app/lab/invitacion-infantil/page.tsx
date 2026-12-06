import type { Metadata } from "next";
import KidsInvite from "@/components/lab/KidsInvite";

export const metadata: Metadata = {
  title: "Demo · Invitación infantil",
  description: "Invitación de cumpleaños infantil ficticia con minijuego de globos, dinosaurio animado, confeti, calendario y confirmación por WhatsApp.",
  alternates: { canonical: "/lab/invitacion-infantil" },
};

export default function Page() {
  return <KidsInvite />;
}
