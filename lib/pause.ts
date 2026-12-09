"use client";

import { create } from "zustand";
import { inputBlock } from "@/lib/input";
import { isHost, togglePause, useRace } from "@/lib/race";

/**
 * Menú de pausa (Esc en el teclado, Start en el control). En la contrarreloj, o si eres el
 * anfitrión, también detiene la carrera; al cerrarlo se reanuda con la cuenta regresiva.
 */
export type PauseView = "main" | "controls";

interface PauseState {
  open: boolean;
  view: PauseView;
  show: () => void;
  /** resume=false: no reanudar la carrera (se va a salir o reiniciar). */
  hide: (resume?: boolean) => void;
  setView: (v: PauseView) => void;
}

let pausedByMenu = false;

export const usePause = create<PauseState>((set) => ({
  open: false,
  view: "main",
  show: () => {
    inputBlock.on = true;
    const r = useRace.getState();
    pausedByMenu = false;
    if (r.stage === "running" && isHost() && !r.paused && r.resumeAt === null) {
      togglePause();
      pausedByMenu = true;
    }
    set({ open: true, view: "main" });
  },
  hide: (resume = true) => {
    inputBlock.on = false;
    const r = useRace.getState();
    if (resume && pausedByMenu && r.stage === "running" && r.paused && r.resumeAt === null) togglePause();
    pausedByMenu = false;
    set({ open: false, view: "main" });
  },
  setView: (view) => set({ view }),
}));

/** Navegación del menú: el teclado y el control mandan aquí sus teclas mientras está abierto. */
export const pauseNav = { handle: null as null | ((code: string) => void) };
