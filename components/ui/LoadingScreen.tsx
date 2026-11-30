"use client";

import { useEffect, useState } from "react";
import { useProgress } from "@react-three/drei";
import { cv } from "@/data/cv";
import { useGame } from "@/store/useGame";

/** Pantalla de carga: progreso real de recursos + arranque del motor de física. */
export default function LoadingScreen() {
  const { progress, active } = useProgress();
  const phase = useGame((s) => s.phase);
  const setPhase = useGame((s) => s.setPhase);
  const [shown, setShown] = useState(0);
  const [hidden, setHidden] = useState(false);
  const [fading, setFading] = useState(false);

  // La física no reporta progreso: avanzamos suavemente hasta 90% y completamos al estar listos.
  useEffect(() => {
    const id = window.setInterval(() => {
      setShown((s) => {
        const ready = phase !== "loading" && !active;
        const target = ready ? 100 : Math.max(Math.min(progress, 100) * 0.9, Math.min(s + 2, 90));
        return s + (target - s) * 0.25;
      });
    }, 50);
    return () => window.clearInterval(id);
  }, [phase, active, progress]);

  const done = phase !== "loading" && !active && shown > 99;

  // Fundido con CSS + temporizador: dura lo mismo aunque el primer frame 3D sea pesado.
  useEffect(() => {
    if (!done) return;
    setFading(true);
    setPhase("playing");
    const id = window.setTimeout(() => setHidden(true), 700);
    return () => window.clearTimeout(id);
  }, [done, setPhase]);

  if (hidden) return null;

  return (
    <div
      className={`absolute inset-0 z-50 grid place-items-center bg-ink transition-[opacity,transform] duration-700 ease-in-out ${fading ? "pointer-events-none scale-105 opacity-0" : ""}`}
      role="status"
      aria-live="polite"
    >
      <div className="w-[min(22rem,80vw)] text-center">
        <p className="font-display text-4xl font-bold">{cv.profile.shortName}</p>
        <p className="mt-1 text-cream/60">Preparando la isla…</p>
        <div className="mt-8 h-3 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-linear-to-r from-coral via-sun to-mint transition-[width] duration-100" style={{ width: `${shown}%` }} />
        </div>
        <p className="mt-3 font-display text-sm text-cream/50 tabular-nums">{Math.round(shown)}%</p>
        <p className="mt-8 text-4xl motion-safe:animate-bounce" aria-hidden>
          🚗
        </p>
      </div>
    </div>
  );
}
