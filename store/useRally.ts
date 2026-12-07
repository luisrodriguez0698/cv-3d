"use client";

import { create } from "zustand";
import { RALLY } from "@/lib/world";
import { recenterCamera } from "@/lib/cameraControl";
import { useGame } from "@/store/useGame";
import { useTour } from "@/store/useTour";

const BEST_KEY = "cv3d:rally:v1";
/** Segundos de la cuenta atrás (3, 2, 1, ¡YA!). */
export const COUNTDOWN = 3;
/** Fotogramas del fantasma por segundo. */
export const GHOST_HZ = 10;

/** Reloj en vivo de la carrera (s): lo avanza RallyDriver cada fotograma sin re-renderizar React. */
export const rallyClock = { time: 0 };

export type RallyStage = "idle" | "countdown" | "running" | "finished";

/** Fotograma del fantasma: x, y, z, qx, qy, qz, qw. */
export type GhostFrame = [number, number, number, number, number, number, number];

export interface RallyRun {
  /** Tiempo total (s). */
  time: number;
  /** Tiempo acumulado (s) en cada punto de control (el último es la meta). */
  splits: number[];
  ghost: GhostFrame[];
}

export const MEDALS = [
  { id: "oro", icon: "🥇", name: "Oro", max: 60 },
  { id: "plata", icon: "🥈", name: "Plata", max: 75 },
  { id: "bronce", icon: "🥉", name: "Bronce", max: 95 },
] as const;

export const medalFor = (t: number) => MEDALS.find((m) => t <= m.max) ?? null;

interface RallyState {
  stage: RallyStage;
  /** Siguiente punto de control (índice en RALLY.checkpoints). */
  next: number;
  /** Tiempo de carrera (s), lo avanza RallyDriver. */
  time: number;
  /** Tiempo restante de la cuenta atrás (s). */
  countdown: number;
  splits: number[];
  /** Diferencia con el mejor tiempo en el último punto de control (s, negativo = más rápido). */
  lastDelta: number | null;
  best: RallyRun | null;
  /** Resultado de la última carrera terminada. */
  result: { time: number; record: boolean; prevBest: number | null } | null;
  start: () => void;
  go: () => void;
  checkpoint: (time: number) => void;
  finish: (run: RallyRun) => void;
  cancel: () => void;
  close: () => void;
}

function loadBest(): RallyRun | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(BEST_KEY);
    if (!raw) return null;
    const r = JSON.parse(raw) as RallyRun;
    return typeof r.time === "number" && Array.isArray(r.splits) && Array.isArray(r.ghost) ? r : null;
  } catch {
    return null;
  }
}

/**
 * Rally contrarreloj: salida → puntos de control por la isla → meta en el mirador.
 * Guarda el mejor tiempo con sus parciales y la trayectoria (fantasma) en localStorage.
 */
export const useRally = create<RallyState>((set, get) => ({
  stage: "idle",
  next: 0,
  time: 0,
  countdown: COUNTDOWN,
  splits: [],
  lastDelta: null,
  best: loadBest(),
  result: null,
  start: () => {
    if (useTour.getState().active) useTour.getState().stop();
    const game = useGame.getState();
    game.setOpenPanel(null);
    if (!game.engineOn) useGame.setState({ engineOn: true, engineReadyAt: 0 });
    game.teleport("rally");
    recenterCamera();
    set({ stage: "countdown", next: 0, time: 0, countdown: COUNTDOWN, splits: [], lastDelta: null, result: null });
  },
  go: () => set({ stage: "running", time: 0 }),
  checkpoint: (time) => {
    const { splits, next, best } = get();
    const bestSplit = best?.splits[next];
    set({ splits: [...splits, time], next: next + 1, lastDelta: bestSplit !== undefined ? time - bestSplit : null });
  },
  finish: (run) => {
    const prev = get().best;
    const record = !prev || run.time < prev.time;
    if (record) {
      try {
        localStorage.setItem(BEST_KEY, JSON.stringify(run));
      } catch {
        /* sin localStorage o sin espacio: el récord vale solo en esta sesión */
      }
    }
    set({ stage: "finished", time: run.time, splits: run.splits, best: record ? run : prev, result: { time: run.time, record, prevBest: prev?.time ?? null } });
  },
  cancel: () => set({ stage: "idle", next: 0, time: 0, splits: [], lastDelta: null }),
  close: () => set({ stage: "idle", result: null }),
}));

export const rallyActive = () => {
  const s = useRally.getState().stage;
  return s === "countdown" || s === "running";
};

/** Siguiente punto de control mientras se corre (para el GPS y la flecha). */
export const rallyTarget = (): { position: [number, number]; index: number } | null => {
  const s = useRally.getState();
  if (s.stage !== "running" && s.stage !== "countdown") return null;
  const p = RALLY.checkpoints[s.next];
  return p ? { position: p, index: s.next } : null;
};

/** "1:02.35" */
export const formatTime = (t: number) => {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
};
