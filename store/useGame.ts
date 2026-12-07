import { create } from "zustand";
import type { ZoneId } from "@/lib/world";
import type { SkillCategory } from "@/data/cv";
import type { TimeOfDay } from "@/lib/environment";

export interface SkillToast {
  id: number;
  name: string;
  level: number;
  category: SkillCategory;
}

let toastId = 1;

export type Quality = "low" | "medium" | "high";
export type Phase = "loading" | "ready" | "playing";

export type IntroState = "pending" | "playing" | "done";

interface GameState {
  phase: Phase;
  /** Intro de cámara tipo dron al empezar. */
  intro: IntroState;
  setIntro: (intro: IntroState) => void;
  /** La pantalla "Jugar" del móvil está tapando el juego. */
  gateBlocking: boolean;
  setGateBlocking: (b: boolean) => void;
  quality: Quality;
  /** Zona en la que está el coche ahora (para el HUD). */
  currentZone: ZoneId | null;
  /** Velocidad en km/h (se actualiza con baja frecuencia para el velocímetro). */
  speedKmh: number;
  /** Panel abierto: mientras no sea null el coche queda detenido. */
  openPanel: string | null;
  /** Petición pendiente de teletransporte (la consume el coche). */
  teleportTo: ZoneId | "spawn" | "rally" | null;
  upsideDown: boolean;
  health: number;
  destroyed: boolean;
  /** Elemento interactivo al alcance ("Pulsa E"). */
  nearby: string | null;
  /** Avisos de skills golpeadas (los muestra el HUD). */
  skillToasts: SkillToast[];
  engineOn: boolean;
  /** performance.now() a partir del cual el motor empuja (tras el arranque). */
  engineReadyAt: number;
  lightsOn: boolean;
  /** Luces intermitentes de emergencia (las cuatro direccionales a la vez). */
  hazards: boolean;
  setHazards: (on: boolean) => void;
  /** Modo foto: sin interfaz, coche quieto y cámara libre. */
  photoMode: boolean;
  setPhotoMode: (on: boolean) => void;
  /** Índice de color del underglow (0 = apagado). */
  underglow: number;
  timeOfDay: TimeOfDay;
  raining: boolean;
  /** Demo del Laboratorio abierta encima del juego (el mundo queda en pausa). */
  demo: { url: string; title: string } | null;
  /** Panel que estaba abierto al abrir la demo (se restaura al volver). */
  demoReturnPanel: string | null;

  setPhase: (phase: Phase) => void;
  setQuality: (q: Quality) => void;
  setCurrentZone: (z: ZoneId | null) => void;
  setSpeed: (kmh: number) => void;
  setOpenPanel: (id: string | null) => void;
  teleport: (to: ZoneId | "spawn" | "rally") => void;
  clearTeleport: () => void;
  setUpsideDown: (v: boolean) => void;
  setHealth: (health: number, destroyed: boolean) => void;
  setNearby: (id: string | null) => void;
  pushSkillToast: (t: Omit<SkillToast, "id">) => void;
  setEngine: (on: boolean, readyAt: number) => void;
  setLights: (on: boolean) => void;
  setUnderglow: (i: number) => void;
  setTimeOfDay: (t: TimeOfDay) => void;
  setRaining: (v: boolean) => void;
  openDemo: (url: string, title: string) => void;
  closeDemo: () => void;
}

export const useGame = create<GameState>()((set) => ({
  phase: "loading",
  intro: "pending",
  setIntro: (intro) => set({ intro }),
  gateBlocking: true,
  setGateBlocking: (gateBlocking) => set({ gateBlocking }),
  quality: "high",
  currentZone: null,
  speedKmh: 0,
  openPanel: null,
  teleportTo: null,
  upsideDown: false,
  health: 100,
  destroyed: false,
  nearby: null,
  skillToasts: [],
  engineOn: true,
  engineReadyAt: 0,
  lightsOn: false,
  hazards: false,
  setHazards: (hazards) => set({ hazards }),
  photoMode: false,
  setPhotoMode: (photoMode) => set({ photoMode, ...(photoMode ? { openPanel: null } : {}) }),
  underglow: 0,
  timeOfDay: 1,
  raining: false,
  demo: null,
  demoReturnPanel: null,

  setPhase: (phase) => set({ phase }),
  setQuality: (quality) => set({ quality }),
  setCurrentZone: (currentZone) => set((s) => (s.currentZone === currentZone ? s : { currentZone })),
  setSpeed: (speedKmh) => set((s) => (s.speedKmh === speedKmh ? s : { speedKmh })),
  setOpenPanel: (openPanel) => set({ openPanel }),
  teleport: (teleportTo) => set({ teleportTo }),
  clearTeleport: () => set({ teleportTo: null }),
  setUpsideDown: (upsideDown) => set((s) => (s.upsideDown === upsideDown ? s : { upsideDown })),
  setNearby: (nearby) => set({ nearby }),
  setEngine: (engineOn, engineReadyAt) => set({ engineOn, engineReadyAt }),
  setLights: (lightsOn) => set({ lightsOn }),
  setUnderglow: (underglow) => set({ underglow }),
  setTimeOfDay: (timeOfDay) => set({ timeOfDay }),
  setRaining: (raining) => set({ raining }),
  openDemo: (url, title) => set((s) => ({ demo: { url, title }, demoReturnPanel: s.openPanel, openPanel: "demo" })),
  closeDemo: () => set((s) => ({ demo: null, openPanel: s.demoReturnPanel, demoReturnPanel: null })),
  pushSkillToast: (t) => {
    const id = toastId++;
    // Máximo 3 a la vez; cada uno se va solo a los 3 s.
    set((s) => ({ skillToasts: [...s.skillToasts.filter((x) => x.name !== t.name), { ...t, id }].slice(-3) }));
    setTimeout(() => set((s) => ({ skillToasts: s.skillToasts.filter((x) => x.id !== id) })), 3000);
  },
  setHealth: (health, destroyed) => set((s) => (s.health === health && s.destroyed === destroyed ? s : { health, destroyed })),
}));
