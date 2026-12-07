"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { tourStop } from "@/lib/tourContent";
import { zoneById } from "@/lib/world";
import { useGame } from "@/store/useGame";
import { MISSION } from "@/store/useProgress";
import { TOUR_STOP_SECONDS, useTour } from "@/store/useTour";

/** Botón para iniciar el recorrido guiado. */
export function TourButton({ className = "", onStart }: { className?: string; onStart?: () => void }) {
  const active = useTour((s) => s.active);
  if (active) return null;
  return (
    <button
      type="button"
      onClick={(e) => {
        useTour.getState().start();
        onStart?.();
        e.currentTarget.blur();
      }}
      className={`pointer-events-auto inline-flex items-center gap-2 rounded-full bg-coral px-4 py-2 font-display text-sm font-bold text-white shadow-[0_4px_0_#c4483b] transition-transform hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-[0_1px_0_#c4483b] ${className}`}
      title="La camioneta conduce sola por todo el CV (≈ 2 min)"
    >
      ▶ Recorrido guiado <span className="font-sans text-xs font-semibold text-white/80">2 min</span>
    </button>
  );
}

/** Estado del recorrido: chip mientras conduce y tarjeta con el resumen en cada parada. */
export default function TourCard({ compact }: { compact: boolean }) {
  const active = useTour((s) => s.active);
  const index = useTour((s) => s.index);
  const stage = useTour((s) => s.stage);
  const stopStart = useTour((s) => s.stopStart);
  const panelOpen = useGame((s) => s.openPanel !== null);
  const card = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (stage === "stopped" && card.current) gsap.fromTo(card.current, { y: 40, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.5, ease: "back.out(1.6)" });
  }, [stage, index]);

  if (!active || panelOpen) return null;
  const step = MISSION[index];
  if (!step) return null;
  const zone = zoneById(step.zone);
  const info = tourStop(step.zone);
  const stopTour = () => useTour.getState().stop();

  if (stage === "driving") {
    return (
      <div className="pointer-events-none absolute inset-x-0 top-[calc(max(8px,env(safe-area-inset-top))+56px)] flex justify-center px-4 sm:top-24">
        <div className="pointer-events-auto flex items-center gap-3 rounded-full bg-ink/85 py-1.5 pr-1.5 pl-4 text-sm font-bold text-cream shadow-xl ring-2 backdrop-blur" style={{ boxShadow: `0 0 0 2px ${zone.color}` }}>
          <span>🎬 Recorrido {index + 1}/{MISSION.length}</span>
          <span style={{ color: zone.color }}>
            ➜ {zone.emoji} {zone.name}
          </span>
          <button type="button" onClick={stopTour} className="rounded-full bg-white/10 px-3 py-1 text-xs hover:bg-white/20" aria-label="Salir del recorrido">
            ✕ Salir
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`pointer-events-none absolute inset-x-0 flex justify-center px-4 ${compact ? "top-[calc(max(8px,env(safe-area-inset-top))+52px)]" : "bottom-6"}`}>
      <div
        ref={card}
        key={index}
        className={`pointer-events-auto w-full overflow-hidden rounded-3xl bg-white text-ink shadow-2xl ${compact ? "max-w-[min(560px,70vw)]" : "max-w-xl"}`}
        role="dialog"
        aria-label={`Parada: ${zone.name}`}
      >
        <div className="h-1.5 w-full bg-ink/10">
          <div className="h-full origin-left" style={{ background: zone.color, animation: `tour-progress ${TOUR_STOP_SECONDS}s linear forwards`, animationDelay: `-${Math.max(0, performance.now() - stopStart)}ms` }} />
        </div>
        <div className={compact ? "p-3" : "p-5"}>
          <p className="text-xs font-bold tracking-widest uppercase" style={{ color: zone.color }}>
            {zone.emoji} {zone.name} · Parada {index + 1} de {MISSION.length}
          </p>
          <p className={`mt-1 font-display font-bold ${compact ? "text-lg" : "text-2xl"}`}>{info.title}</p>
          <ul className={`mt-2 space-y-1 text-ink/75 ${compact ? "text-xs" : "text-sm"}`}>
            {info.lines.slice(0, compact ? 2 : 4).map((l) => (
              <li key={l} className="truncate">
                • {l}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => useGame.getState().setOpenPanel(info.panel)} className="rounded-xl px-4 py-2 text-sm font-bold text-white" style={{ background: zone.color }}>
              Ver detalles
            </button>
            <button type="button" onClick={() => useTour.getState().next()} className="rounded-xl bg-ink px-4 py-2 text-sm font-bold text-cream">
              {index + 1 < MISSION.length ? "Siguiente ▶" : "Terminar ✓"}
            </button>
            <button type="button" onClick={stopTour} className="rounded-xl px-3 py-2 text-sm font-bold text-ink/60 hover:text-ink">
              Salir
            </button>
          </div>
        </div>
      </div>
      <style>{`@keyframes tour-progress { from { transform: scaleX(0) } to { transform: scaleX(1) } }`}</style>
    </div>
  );
}
