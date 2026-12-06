"use client";

import { create } from "zustand";

const BEST_KEY = "cv3d:bestJump:v1";

interface Stunt {
  key: number;
  seconds: number;
  record: boolean;
}

interface StuntState {
  current: Stunt | null;
  best: number;
  /** Registra un salto; devuelve si es récord. */
  jump: (seconds: number) => boolean;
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

/** Saltos: aviso en pantalla y mejor marca guardada en el navegador. */
export const useStunt = create<StuntState>((set, get) => ({
  current: null,
  best: loadBest(),
  jump: (seconds) => {
    const record = seconds > get().best + 0.05;
    if (record) {
      try {
        localStorage.setItem(BEST_KEY, seconds.toFixed(2));
      } catch {
        /* sin localStorage */
      }
    }
    set((s) => ({ current: { key: Date.now(), seconds, record }, best: record ? seconds : s.best }));
    return record;
  },
  clear: (key) => set((s) => (s.current?.key === key ? { current: null } : s)),
}));
