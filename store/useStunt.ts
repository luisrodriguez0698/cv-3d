"use client";

import { create } from "zustand";

const BEST_KEY = "cv3d:bestJump:v1";

/** Aviso grande en el centro de la pantalla (saltos, mirador, etc.). */
export interface Banner {
  key: number;
  title: string;
  subtitle: string;
  note?: string;
}

interface StuntState {
  current: Banner | null;
  best: number;
  /** Registra un salto (con sus acrobacias, si hubo) y muestra su aviso; devuelve si es récord. */
  jump: (seconds: number, tricks?: Trick[]) => boolean;
  banner: (b: Omit<Banner, "key">) => void;
  clear: (key: number) => void;
}

function loadBest() {
  if (typeof window === "undefined") return 0;
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}

/** Acrobacia detectada en el aire. */
export interface Trick {
  name: string;
  points: number;
}

/**
 * Convierte la rotación acumulada en el aire (grados, ejes locales) en acrobacias.
 * Hay holgura para que una vuelta "casi completa" que cae sobre las ruedas cuente.
 */
export function detectTricks(spinDeg: number, flipDeg: number, rollDeg: number): Trick[] {
  const out: Trick[] = [];
  const halfSpins = Math.floor((Math.abs(spinDeg) + 45) / 180);
  if (halfSpins >= 1) out.push({ name: `Giro ${halfSpins * 180}°`, points: halfSpins * 180 + (halfSpins >= 2 ? 200 : 0) });
  const flips = Math.floor((Math.abs(flipDeg) + 70) / 360);
  if (flips >= 1) out.push({ name: `${flipDeg > 0 ? "Mortal adelante" : "Mortal atrás"}${flips > 1 ? ` ×${flips}` : ""}`, points: flips * 900 });
  const rolls = Math.floor((Math.abs(rollDeg) + 70) / 360);
  if (rolls >= 1) out.push({ name: `Tonel${rolls > 1 ? ` ×${rolls}` : ""}`, points: rolls * 700 });
  return out;
}

/** Pista para descubrir las acrobacias (teclado o botones táctiles). */
function trickTip() {
  const touch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  return touch ? "Tip: en el aire, DERRAPE + ◀ ▶ = giro · DERRAPE + GAS = mortal" : "Tip: en el aire, Espacio + A/D = giro · Espacio + W/S = mortal";
}

const RATINGS: [number, string][] = [
  [2.2, "¡Vuelo épico!"],
  [1.5, "¡Gran salto!"],
  [1.0, "¡Buen salto!"],
  [0, "¡Salto!"],
];

export const useStunt = create<StuntState>((set, get) => ({
  current: null,
  best: loadBest(),
  jump: (seconds, tricks = []) => {
    const prevBest = get().best;
    const record = seconds > prevBest + 0.05;
    if (record) {
      try {
        localStorage.setItem(BEST_KEY, seconds.toFixed(2));
      } catch {
        /* sin localStorage */
      }
    }
    const best = record ? seconds : prevBest;
    const points = Math.round(seconds * 100) + tricks.reduce((a, t) => a + t.points, 0);
    set({
      best,
      current: {
        key: Date.now(),
        title: tricks.length ? `¡${tricks.map((t) => t.name).join(" + ")}!` : RATINGS.find(([min]) => seconds >= min)![1],
        subtitle: tricks.length ? `🤸 +${points} pts · ${seconds.toFixed(1)} s en el aire` : `🦅 ${seconds.toFixed(1)} s en el aire`,
        note: record ? "🏆 ¡Nuevo récord de vuelo!" : tricks.length ? `Récord: ${best.toFixed(1)} s` : trickTip(),
      },
    });
    return record;
  },
  banner: (b) => set({ current: { ...b, key: Date.now() } }),
  clear: (key) => set((s) => (s.current?.key === key ? { current: null } : s)),
}));
