"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { useGame } from "@/store/useGame";
import { useIsTouch } from "./TouchControls";

export const TUTORIAL_KEY = "cv3d:tutorial:v1";
export const TUTORIAL_ID = "tutorial";

/** Abre el tutorial la primera vez que se juega (guardado en localStorage). */
export function useFirstTimeTutorial() {
  const phase = useGame((s) => s.phase);
  const intro = useGame((s) => s.intro);
  useEffect(() => {
    // Después de la intro de cámara, y no si el visitante llegó directo al recorrido guiado.
    if (phase !== "playing" || intro !== "done") return;
    if (new URLSearchParams(window.location.search).has("tour")) return;
    try {
      if (!localStorage.getItem(TUTORIAL_KEY)) useGame.getState().setOpenPanel(TUTORIAL_ID);
    } catch {
      /* localStorage bloqueado: no pasa nada */
    }
  }, [phase, intro]);
}

export function closeTutorial() {
  try {
    localStorage.setItem(TUTORIAL_KEY, "1");
  } catch {
    /* ignorar */
  }
  useGame.getState().setOpenPanel(null);
}

const STEPS = [
  { keys: ["W", "S"], text: "Acelerar y frenar / marcha atrás (un toque es suave; mantenla para ir a fondo)" },
  { keys: ["A", "D"], text: "Girar" },
  { keys: ["Espacio"], text: "Freno de mano: púlsalo para ponerlo y otra vez para quitarlo" },
  { keys: ["E"], text: "Ver la información de lo que tienes cerca" },
  { keys: ["R"], text: "Enderezar el coche si vuelcas" },
  { keys: ["🖱️", "C"], text: "Arrastra para mover la cámara · C para centrarla" },
  { keys: ["I", "L", "Q"], text: "Motor, luces e intermitentes de emergencia" },
  { keys: ["Z", "X", "V"], text: "Direccional izquierda / derecha y vista desde el asiento" },
  { keys: ["G", "K"], text: "Tracción 2H / 4H / 4L (para lodo y cuestas) · caja automática o estándar (Shift / F)" },
  { keys: ["N", "U", "T"], text: "Día / noche · luz neón · lluvia" },
  { keys: ["O"], text: "Limpiaparabrisas (lento / rápido) para la lluvia y el lodo" },
  { keys: ["🎮"], text: "¿Tienes un control de Xbox? Conéctalo: RT / LT aceleran y frenan según cuánto aprietes" },
  { keys: ["🎯"], text: "Sigue la flecha: recorre mi CV, busca 10 tokens </> y logros" },
];

/** Versión táctil: botones en pantalla en lugar de teclas. */
const TOUCH_STEPS = [
  { keys: ["◀", "▶"], text: "Girar" },
  { keys: ["Gas", "Freno"], text: "Acelerar · frenar y marcha atrás: abajo del pedal es suave, arriba a fondo" },
  { keys: ["Derrape"], text: "Freno de mano para derrapar" },
  { keys: ["👆"], text: "Toca el aviso para ver la información" },
  { keys: ["R"], text: "Enderezar el coche si vuelcas" },
  { keys: ["⬅", "🎥", "➡"], text: "Direccionales, vista desde el asiento y limpiaparabrisas" },
  { keys: ["🎮"], text: "También puedes conectar un control de Xbox por Bluetooth" },
  { keys: ["4H", "AT"], text: "En el menú: tracción 2H/4H/4L y caja automática o estándar (+ / −)" },
  { keys: ["☰"], text: "Menú: zonas, luces, día / noche, lluvia, misión" },
];

export default function Tutorial() {
  const isTouch = useIsTouch();
  const open = useGame((s) => s.openPanel === TUTORIAL_ID);
  const card = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open || !card.current) return;
    btn.current?.focus();
    const tween = gsap.fromTo(card.current, { y: 30, scale: 0.95, autoAlpha: 0 }, { y: 0, scale: 1, autoAlpha: 1, duration: 0.5, ease: "back.out(1.7)" });
    return () => void tween.kill();
  }, [open]);

  if (!open) return null;

  return (
    <div className="absolute inset-0 z-40 grid place-items-center bg-ink/40 p-4 backdrop-blur-[2px]">
      <div ref={card} role="dialog" aria-modal="true" aria-labelledby="tut-title" className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl bg-white p-7 text-ink shadow-2xl">
        <p className="text-4xl" aria-hidden>
          🚗💨
        </p>
        <h2 id="tut-title" className="mt-2 font-display text-3xl font-bold">
          ¡Bienvenido a mi isla!
        </h2>
        <p className="mt-2 text-ink/70">
          Cada zona es una parte de mi CV. Conduce hasta las vallas, edificios y bloques, y {isTouch ? "toca el aviso" : <>pulsa <span className="kbd">E</span></>} para ver los detalles.
        </p>
        <ul className="mt-5 space-y-2.5">
          {(isTouch ? TOUCH_STEPS : STEPS).map((s) => (
            <li key={s.text} className="flex items-center gap-3 text-sm">
              <span className="flex min-w-24 gap-1">
                {s.keys.map((k) => (
                  <span key={k} className="kbd ring-1 ring-ink/15">
                    {k}
                  </span>
                ))}
              </span>
              {s.text}
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-ink/55">Tip: los muros, cajas y barriles rojos se pueden destruir… y los barriles explotan 💥</p>
        <button ref={btn} type="button" onClick={closeTutorial} className="mt-6 w-full rounded-2xl bg-coral py-3.5 font-display text-lg font-bold text-white shadow-[0_6px_0_#c4483b] active:translate-y-1 active:shadow-[0_2px_0_#c4483b]">
          ¡A conducir!
        </button>
      </div>
    </div>
  );
}
