"use client";

import { useEffect, useState } from "react";
import { photo, recenterCamera } from "@/lib/cameraControl";
import { TIME_LABEL } from "@/lib/environment";
import { cycleTimeOfDay, toggleRain } from "@/lib/vehicle";
import { useGame } from "@/store/useGame";

const LENSES = [
  { fov: 55, label: "Normal" },
  { fov: 80, label: "Gran angular" },
  { fov: 30, label: "Teleobjetivo" },
] as const;

/** Botón para entrar al modo foto. */
export function PhotoButton({ className = "", onStart }: { className?: string; onStart?: () => void }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        useGame.getState().setPhotoMode(true);
        onStart?.();
        e.currentTarget.blur();
      }}
      className={`pointer-events-auto grid size-10 place-items-center rounded-full bg-white/85 text-lg shadow transition hover:-translate-y-0.5 hover:bg-white ${className}`}
      title="Modo foto (P)"
      aria-label="Modo foto"
    >
      📷
    </button>
  );
}

/** Interfaz mínima del modo foto: hora, lluvia, lente, capturar y salir. */
export default function PhotoMode({ isTouch }: { isTouch: boolean }) {
  const timeOfDay = useGame((s) => s.timeOfDay);
  const raining = useGame((s) => s.raining);
  const [lens, setLens] = useState(0);
  const [flash, setFlash] = useState(0);

  useEffect(() => {
    photo.fov = 55;
    return () => {
      photo.fov = 55;
      recenterCamera();
    };
  }, []);

  const btn = "pointer-events-auto rounded-xl bg-white/90 px-3 py-2 text-sm font-bold text-ink shadow hover:bg-white";
  return (
    <>
      {flash > 0 && <div key={flash} className="pointer-events-none absolute inset-0 bg-white motion-safe:animate-[photo-flash_0.45s_ease-out_forwards]" />}
      <p className="pointer-events-none absolute inset-x-0 top-[max(12px,env(safe-area-inset-top))] text-center text-xs font-semibold text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.6)]">
        📷 Modo foto · {isTouch ? "Arrastra para girar · pellizca para acercar" : "Arrastra para girar · rueda para acercar · P o Esc para salir"}
      </p>
      <div className="pointer-events-none absolute inset-x-0 bottom-[max(14px,env(safe-area-inset-bottom))] flex flex-wrap items-center justify-center gap-2 px-3">
        <button type="button" className={btn} onClick={() => cycleTimeOfDay()}>
          {TIME_LABEL[timeOfDay].icon} {TIME_LABEL[timeOfDay].label}
        </button>
        <button type="button" className={btn} onClick={() => toggleRain()}>
          {raining ? "🌧️ Lluvia" : "☀️ Despejado"}
        </button>
        <button
          type="button"
          className={btn}
          onClick={() => {
            const next = (lens + 1) % LENSES.length;
            setLens(next);
            photo.fov = LENSES[next]!.fov;
          }}
        >
          🔭 {LENSES[lens]!.label}
        </button>
        <button
          type="button"
          className="pointer-events-auto rounded-xl bg-coral px-5 py-2 text-base font-bold text-white shadow-[0_4px_0_#c4483b] active:translate-y-0.5"
          onClick={() => {
            photo.capture = true;
            setFlash((f) => f + 1);
          }}
        >
          📸 Capturar
        </button>
        <button type="button" className="pointer-events-auto rounded-xl bg-ink/85 px-3 py-2 text-sm font-bold text-cream shadow" onClick={() => useGame.getState().setPhotoMode(false)}>
          ✕ Salir
        </button>
      </div>
      <style>{`@keyframes photo-flash { from { opacity: 0.85 } to { opacity: 0 } }`}</style>
    </>
  );
}
