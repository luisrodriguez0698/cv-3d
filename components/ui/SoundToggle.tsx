"use client";

import { useSyncExternalStore } from "react";
import { gameAudio } from "@/lib/audio";

/** Botón para activar / silenciar el sonido (también tecla M). */
export default function SoundToggle() {
  const muted = useSyncExternalStore(
    (cb) => gameAudio.subscribe(cb),
    () => gameAudio.muted,
    () => false,
  );
  return (
    <button
      type="button"
      onClick={(e) => {
        if (!gameAudio.started) {
          // Primer clic: arrancar el audio y asegurarse de que suena.
          gameAudio.start();
          gameAudio.setMuted(false);
        } else {
          gameAudio.setMuted(!muted);
        }
        e.currentTarget.blur();
      }}
      className="pointer-events-auto grid size-9 place-items-center rounded-full bg-white/90 text-base shadow-lg backdrop-blur hover:bg-white"
      aria-label={muted ? "Activar sonido" : "Silenciar"}
      aria-pressed={!muted}
      title={muted ? "Activar sonido (M)" : "Silenciar (M)"}
    >
      {muted ? "🔇" : "🔊"}
    </button>
  );
}
