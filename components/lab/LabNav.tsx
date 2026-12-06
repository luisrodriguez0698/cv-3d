"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/** Pastilla flotante para volver al Laboratorio desde cualquier demo. */
export default function LabNav() {
  const pathname = usePathname();
  const isIndex = pathname === "/lab";
  // Dentro del visor del juego (iframe) el botón "Volver al juego" ya está arriba.
  const [embedded, setEmbedded] = useState(false);
  useEffect(() => setEmbedded(window.self !== window.top), []);
  if (embedded) return null;
  return (
    <nav aria-label="Laboratorio" className="no-print fixed bottom-4 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-1 rounded-full bg-[#120f1d]/85 p-1 text-sm font-semibold text-[#fff6ea] shadow-2xl ring-1 ring-white/15 backdrop-blur">
      <Link href={isIndex ? "/" : "/lab"} className="rounded-full px-3.5 py-1.5 hover:bg-white/10">
        ← {isIndex ? "Inicio" : "Laboratorio"}
      </Link>
      <Link href="/drive" className="rounded-full bg-[#ff6b5b] px-3.5 py-1.5 text-white">
        Conducir 🚗
      </Link>
    </nav>
  );
}
