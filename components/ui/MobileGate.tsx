"use client";

import { useEffect, useState } from "react";
import { useGame } from "@/store/useGame";
import { useIsTouch } from "./TouchControls";

type OrientationLock = ScreenOrientation & { lock?: (o: "landscape") => Promise<void> };

/** Pantalla completa + bloqueo en horizontal (Android/Chrome). En iPhone Safari no existe: se pide girar. */
async function enterLandscapeFullscreen() {
  try {
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) await el.requestFullscreen({ navigationUI: "hide" });
  } catch {
    /* el navegador no lo permite */
  }
  try {
    await (screen.orientation as OrientationLock | undefined)?.lock?.("landscape");
  } catch {
    /* sin soporte de bloqueo (iOS, escritorio) */
  }
}

function useMediaQuery(q: string) {
  const [match, setMatch] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const update = () => setMatch(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [q]);
  return match;
}

/**
 * Puerta de entrada en móvil:
 * 1) botón "Jugar" que activa pantalla completa y horizontal,
 * 2) en vertical, el juego queda tapado con "Gira tu teléfono",
 * 3) en iPhone, sugerencia de "Agregar a inicio" (abre sin barras del navegador).
 */
export default function MobileGate() {
  const isTouch = useIsTouch();
  const phase = useGame((s) => s.phase);
  const portrait = useMediaQuery("(orientation: portrait)");
  const standalone = useMediaQuery("(display-mode: fullscreen), (display-mode: standalone)");
  const [started, setStarted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [env, setEnv] = useState({ fsSupported: false, ios: false });

  useEffect(() => {
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    setEnv({ fsSupported: !!document.documentElement.requestFullscreen && !/iPhone|iPod/.test(navigator.userAgent), ios });
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    onFs();
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  // ¿Tapa la pantalla de inicio el juego? (la intro de cámara espera a que se quite).
  useEffect(() => {
    const touch = window.matchMedia("(pointer: coarse)").matches;
    const sa = window.matchMedia("(display-mode: fullscreen), (display-mode: standalone)").matches;
    useGame.getState().setGateBlocking(touch && !started && !sa);
  }, [started]);

  if (!isTouch || phase !== "playing") return null;

  const play = async () => {
    await enterLandscapeFullscreen();
    setStarted(true);
  };

  // 1) Pantalla de inicio (una vez por visita).
  if (!started && !standalone) {
    return (
      <div className="absolute inset-0 z-[70] grid place-items-center bg-ink/85 p-6 text-center text-cream backdrop-blur">
        <div>
          <p className="text-5xl" aria-hidden>
            🏎️
          </p>
          <h2 className="mt-3 font-display text-2xl font-bold">¡Listo para conducir!</h2>
          <p className="mx-auto mt-2 max-w-xs text-sm text-cream/70">
            {env.fsSupported ? "Se abrirá en pantalla completa y en horizontal para que juegues cómodo." : "Pon el teléfono en horizontal para jugar."}
          </p>
          <button type="button" onClick={play} className="mt-6 rounded-2xl bg-coral px-8 py-4 font-display text-xl font-bold text-white shadow-[0_6px_0_#c4483b] active:translate-y-1 active:shadow-[0_2px_0_#c4483b]">
            {env.fsSupported ? "Jugar en pantalla completa" : "Jugar"}
          </button>
          {env.ios && (
            <p className="mx-auto mt-5 max-w-xs text-xs text-cream/55">
              💡 En iPhone, para quitar las barras del navegador: botón <b>Compartir</b> → <b>Agregar a inicio</b>, y abre la isla desde el icono.
            </p>
          )}
        </div>
      </div>
    );
  }

  // 2) En vertical: pedir girar (en Android se puede girar solo con un toque).
  if (portrait) {
    return (
      <div className="absolute inset-0 z-[70] grid place-items-center bg-ink p-6 text-center text-cream">
        <div>
          <div className="mx-auto h-24 w-14 rounded-2xl border-4 border-cream/80 motion-safe:animate-[rotate-phone_2.2s_ease-in-out_infinite]" aria-hidden />
          <h2 className="mt-6 font-display text-2xl font-bold">Gira tu teléfono</h2>
          <p className="mt-2 text-sm text-cream/70">La isla se juega en horizontal.</p>
          {env.fsSupported && (
            <button type="button" onClick={enterLandscapeFullscreen} className="mt-6 rounded-2xl bg-coral px-6 py-3 font-display text-lg font-bold text-white">
              Girar automáticamente
            </button>
          )}
        </div>
        <style>{`@keyframes rotate-phone { 0%, 20% { transform: rotate(0deg) } 50%, 70% { transform: rotate(-90deg) } 100% { transform: rotate(0deg) } }`}</style>
      </div>
    );
  }

  // 3) Si salió de pantalla completa, un botón discreto para volver.
  if (env.fsSupported && !fullscreen && !standalone) {
    return (
      <button
        type="button"
        onClick={enterLandscapeFullscreen}
        aria-label="Volver a pantalla completa"
        className="absolute top-[max(8px,env(safe-area-inset-top))] left-1/2 z-[35] -translate-x-1/2 translate-y-9 rounded-full bg-ink/70 px-3 py-1 text-xs font-bold text-cream backdrop-blur"
      >
        ⛶ Pantalla completa
      </button>
    );
  }
  return null;
}
