"use client";

import { create } from "zustand";
import type { Quality } from "@/store/useGame";

/**
 * Ajustes del jugador (se guardan en el dispositivo): volúmenes por tipo de sonido, gráficos y
 * opciones de la sala. Los volúmenes van de 0 a 1.
 */

export interface Volumes {
  /** Todo el juego. */
  master: number;
  /** Motor de tu camioneta. */
  engine: number;
  /** Golpes, claxon, derrapes, explosiones… */
  effects: number;
  /** Lluvia y viento. */
  ambient: number;
  /** Motores y claxon de los demás jugadores. */
  players: number;
  /** Chat de voz. */
  voice: number;
}

export interface SettingsState extends Volumes {
  /** "auto": baja sola si no llega a los fps; si no, fija. */
  graphics: "auto" | Quality;
  /** Nombres sobre los coches de los demás. */
  nameTags: boolean;
  /** Avisos en el chat cuando alguien entra o sale. */
  joinNotices: boolean;
  /** Contador de cuadros por segundo en pantalla. */
  showFps: boolean;
  /** Flechas de guía hacia la siguiente zona (sobre el coche y en el suelo). */
  guides: boolean;
  set: (patch: Partial<Omit<SettingsState, "set" | "reset">>) => void;
  reset: () => void;
}

const KEY = "cv3d:settings:v1";
export const DEFAULT_SETTINGS = { master: 0.9, engine: 1, effects: 1, ambient: 1, players: 1, voice: 1, graphics: "auto" as const, nameTags: true, joinNotices: true, showFps: false, guides: false };

function load(): Partial<SettingsState> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<SettingsState>;
  } catch {
    return {};
  }
}

export const useSettings = create<SettingsState>((set, get) => ({
  ...DEFAULT_SETTINGS,
  ...load(),
  set: (patch) => {
    set(patch);
    const { set: _s, reset: _r, ...data } = get();
    void _s;
    void _r;
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      /* sin localStorage */
    }
  },
  reset: () => get().set({ ...DEFAULT_SETTINGS }),
}));
