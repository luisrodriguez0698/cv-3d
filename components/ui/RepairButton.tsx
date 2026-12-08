"use client";

import { REPAIR_RACE_S, requestRepair, useRepair } from "@/lib/repair";
import { useRace } from "@/lib/race";
import { useGame } from "@/store/useGame";

/**
 * Botón "Reparar" (PC y celular): arregla el coche ahí mismo. En carrera hay que estar parado y
 * tarda unos segundos (se ve la barra llenándose). Se oculta si el coche está entero o explotado.
 */
export default function RepairButton({ dark = false, className = "" }: { dark?: boolean; className?: string }) {
  const health = useGame((s) => s.health);
  const destroyed = useGame((s) => s.destroyed);
  const until = useRepair((s) => s.until);
  const racing = useRace((s) => s.stage === "running");
  if (until !== null)
    return (
      <div className={`relative overflow-hidden rounded-lg px-2 py-1 text-[11px] font-bold ${dark ? "bg-white/15 text-cream" : "bg-ink/10 text-ink"} ${className}`} aria-live="polite">
        {/* Barra que se llena en lo que dura la reparación. */}
        <span key={until} className="absolute inset-y-0 left-0 bg-[#22c38e]/45" style={{ animation: `repair-fill ${REPAIR_RACE_S}s linear forwards` }} />
        <span className="relative">🔧 Reparando…</span>
        <style>{"@keyframes repair-fill{from{width:0}to{width:100%}}"}</style>
      </div>
    );
  if (destroyed || health >= 100) return null;
  return (
    <button
      type="button"
      onClick={(e) => {
        requestRepair();
        e.currentTarget.blur();
      }}
      title={racing ? `Detente y repara (${REPAIR_RACE_S} s) · tecla Y` : "Reparar ahí mismo · tecla Y"}
      className={`pointer-events-auto rounded-lg px-2 py-1 text-[11px] font-bold transition active:scale-95 ${health <= 25 ? "animate-pulse" : ""} ${dark ? "bg-[#22c38e] text-white" : "bg-ink text-cream hover:bg-ink/80"} ${className}`}
    >
      🔧 Reparar
    </button>
  );
}
