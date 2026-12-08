import { create } from "zustand";
import type { ZoneId } from "@/lib/world";
import type { SkillCategory } from "@/data/cv";
import type { TimeOfDay } from "@/lib/environment";
import type { DriveMode, Transmission } from "@/lib/drivetrain";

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
  /** Marcha para el HUD ("P", "R", "D3", "2"…). */
  gear: string;
  /** Freno de mano puesto (Espacio). */
  parkingBrake: boolean;
  setParkingBrake: (on: boolean) => void;
  setGearLabel: (gear: string) => void;
  /** Panel abierto: mientras no sea null el coche queda detenido. */
  openPanel: string | null;
  /** Petición pendiente de teletransporte (la consume el coche). */
  teleportTo: ZoneId | "spawn" | "rally" | "sierra" | "desierto" | null;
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
  /** Direccional manual: 1 = izquierda, -1 = derecha, 0 = apagada. */
  blinker: -1 | 0 | 1;
  setBlinker: (b: -1 | 0 | 1) => void;
  /** Caja automática o estándar (manual). */
  transmission: Transmission;
  /** Tracción: 2H (trasera), 4H (4x4) o 4L (4x4 con reductora). */
  driveMode: DriveMode;
  /** Aviso corto en pantalla ("Detente para meter 4L", "¡Te pasaste el alto!"…). */
  notice: { id: number; text: string } | null;
  showNotice: (text: string, ms?: number) => void;
  /** Modo foto: sin interfaz, coche quieto y cámara libre. */
  photoMode: boolean;
  setPhotoMode: (on: boolean) => void;
  /** Limpiaparabrisas: 0 apagado, 1 lento, 2 rápido. */
  wipers: 0 | 1 | 2;
  setWipers: (w: 0 | 1 | 2) => void;
  /** Hay un control (Xbox…) conectado. */
  gamepad: boolean;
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
  teleport: (to: ZoneId | "spawn" | "rally" | "sierra" | "desierto") => void;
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
  gear: "P",
  parkingBrake: false,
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
  blinker: 0,
  setBlinker: (blinker) => set({ blinker }),
  transmission: "auto",
  driveMode: "4H",
  notice: null,
  showNotice: (text, ms = 2400) => {
    const id = toastId++;
    set({ notice: { id, text } });
    setTimeout(() => set((s) => (s.notice?.id === id ? { notice: null } : s)), ms);
  },
  photoMode: false,
  setPhotoMode: (photoMode) => set({ photoMode, ...(photoMode ? { openPanel: null } : {}) }),
  underglow: 0,
  wipers: 0,
  gamepad: false,
  timeOfDay: 1,
  raining: false,
  demo: null,
  demoReturnPanel: null,

  setPhase: (phase) => set({ phase }),
  setQuality: (quality) => set({ quality }),
  setCurrentZone: (currentZone) => set((s) => (s.currentZone === currentZone ? s : { currentZone })),
  setParkingBrake: (parkingBrake) => set({ parkingBrake }),
  setGearLabel: (gear) => set((s) => (s.gear === gear ? s : { gear })),
  setSpeed: (speedKmh) => set((s) => (s.speedKmh === speedKmh ? s : { speedKmh })),
  setOpenPanel: (openPanel) => set({ openPanel }),
  teleport: (teleportTo) => set({ teleportTo }),
  clearTeleport: () => set({ teleportTo: null }),
  setUpsideDown: (upsideDown) => set((s) => (s.upsideDown === upsideDown ? s : { upsideDown })),
  setNearby: (nearby) => set({ nearby }),
  setEngine: (engineOn, engineReadyAt) => set({ engineOn, engineReadyAt }),
  setLights: (lightsOn) => set({ lightsOn }),
  setUnderglow: (underglow) => set({ underglow }),
  setWipers: (wipers) => set({ wipers }),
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
