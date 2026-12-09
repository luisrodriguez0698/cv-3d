"use client";

import { create } from "zustand";

/**
 * Controles configurables (teclado y control). El juego sigue hablando en "teclas canónicas" (las de
 * siempre: W, Espacio, R…); aquí solo se traduce la tecla o botón que el jugador eligió a la canónica.
 * Así ningún sistema tiene que saber de la configuración.
 */

export type ActionId =
  | "gas"
  | "brake"
  | "left"
  | "right"
  | "handbrake"
  | "reset"
  | "horn"
  | "view"
  | "camera"
  | "gearUp"
  | "gearDown"
  | "gearbox"
  | "drive"
  | "lights"
  | "hazards"
  | "blinkL"
  | "blinkR"
  | "repair"
  | "interact"
  | "wipers"
  | "photo";

export interface ActionDef {
  id: ActionId;
  label: string;
  /** Tecla canónica (la que entiende el juego) y tecla por defecto. */
  key: string;
  /** Botón por defecto del control (mapeo estándar) o null si no tiene. */
  pad: number | null;
  /** Se usa en el aire / volcado: se explica en la pantalla de controles. */
  hint?: string;
}

export const ACTIONS: ActionDef[] = [
  { id: "gas", label: "Acelerar", key: "KeyW", pad: null, hint: "En el aire: inclina hacia adelante" },
  { id: "brake", label: "Frenar / reversa", key: "KeyS", pad: null, hint: "En el aire: inclina hacia atrás" },
  { id: "left", label: "Izquierda", key: "KeyA", pad: null, hint: "En el aire o volcado: ladea / gira" },
  { id: "right", label: "Derecha", key: "KeyD", pad: null, hint: "En el aire o volcado: ladea / gira" },
  { id: "handbrake", label: "Freno de mano · acrobacias", key: "Space", pad: 0 },
  { id: "reset", label: "Enderezar / último checkpoint", key: "KeyR", pad: 8 },
  { id: "horn", label: "Claxon", key: "KeyB", pad: 1 },
  { id: "view", label: "Vista interior", key: "KeyV", pad: 3 },
  { id: "camera", label: "Centrar cámara", key: "KeyC", pad: 11 },
  { id: "gearUp", label: "Subir marcha", key: "ShiftLeft", pad: 5 },
  { id: "gearDown", label: "Bajar marcha", key: "KeyF", pad: 4 },
  { id: "gearbox", label: "Manual / automática", key: "KeyK", pad: null },
  { id: "drive", label: "Tracción 2H / 4H / 4L", key: "KeyG", pad: 13 },
  { id: "lights", label: "Luces", key: "KeyL", pad: 12 },
  { id: "hazards", label: "Intermitentes", key: "KeyQ", pad: 10 },
  { id: "blinkL", label: "Direccional izquierda", key: "KeyZ", pad: 14 },
  { id: "blinkR", label: "Direccional derecha", key: "KeyX", pad: 15 },
  { id: "repair", label: "Reparar", key: "KeyY", pad: null },
  { id: "interact", label: "Ver información", key: "KeyE", pad: 2 },
  { id: "wipers", label: "Limpiaparabrisas", key: "KeyO", pad: null },
  { id: "photo", label: "Modo foto", key: "KeyP", pad: null },
];

/** Botones que no se pueden asignar: gatillos (acelerar/frenar) y Start (menú). */
export const PAD_RESERVED = new Set([6, 7, 9]);
/** Teclas que no se pueden asignar (las usa el menú). */
export const KEY_RESERVED = new Set(["Escape", "Enter"]);

const PAD_NAMES = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "View", "Start", "L3", "R3", "↑", "↓", "←", "→", "Guía"];
export const padName = (i: number | null) => (i === null ? "—" : (PAD_NAMES[i] ?? `B${i}`));

/** Nombre corto de una tecla para mostrarla. */
export function keyName(code: string | null) {
  if (!code) return "—";
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  const map: Record<string, string> = {
    Space: "Espacio",
    ShiftLeft: "Shift",
    ShiftRight: "Shift der.",
    ControlLeft: "Ctrl",
    ControlRight: "Ctrl der.",
    AltLeft: "Alt",
    ArrowUp: "↑",
    ArrowDown: "↓",
    ArrowLeft: "←",
    ArrowRight: "→",
    Tab: "Tab",
    Backspace: "Retroceso",
  };
  return map[code] ?? code.replace("Numpad", "Num ");
}

interface ControlsState {
  keys: Record<ActionId, string>;
  pad: Record<ActionId, number | null>;
  /** Vibración del control. */
  vibration: boolean;
  /** Invertir el eje vertical de la cámara (stick derecho). */
  invertY: boolean;
  setKey: (id: ActionId, code: string) => void;
  setPad: (id: ActionId, button: number) => void;
  set: (patch: Partial<Pick<ControlsState, "vibration" | "invertY">>) => void;
  reset: () => void;
}

const STORE_KEY = "cv3d:controls:v1";
const defaults = () => ({
  keys: Object.fromEntries(ACTIONS.map((a) => [a.id, a.key])) as Record<ActionId, string>,
  pad: Object.fromEntries(ACTIONS.map((a) => [a.id, a.pad])) as Record<ActionId, number | null>,
  vibration: true,
  invertY: false,
});

function load() {
  const d = defaults();
  if (typeof window === "undefined") return d;
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}") as Partial<ReturnType<typeof defaults>>;
    return { keys: { ...d.keys, ...s.keys }, pad: { ...d.pad, ...s.pad }, vibration: s.vibration ?? d.vibration, invertY: s.invertY ?? d.invertY };
  } catch {
    return d;
  }
}

function save(s: ControlsState) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ keys: s.keys, pad: s.pad, vibration: s.vibration, invertY: s.invertY }));
  } catch {
    /* sin localStorage */
  }
}

export const useControls = create<ControlsState>((set, get) => ({
  ...load(),
  // Si la tecla ya era de otra acción, se intercambian (nunca quedan dos acciones en la misma).
  setKey: (id, code) => {
    const keys = { ...get().keys };
    const other = (Object.keys(keys) as ActionId[]).find((k) => k !== id && keys[k] === code);
    if (other) keys[other] = keys[id];
    keys[id] = code;
    set({ keys });
    save(get());
  },
  setPad: (id, button) => {
    const pad = { ...get().pad };
    const other = (Object.keys(pad) as ActionId[]).find((k) => k !== id && pad[k] === button);
    if (other) pad[other] = pad[id];
    pad[id] = button;
    set({ pad });
    save(get());
  },
  set: (patch) => {
    set(patch);
    save(get());
  },
  reset: () => {
    set(defaults());
    save(get());
  },
}));

/** Mientras se espera la nueva tecla / botón en la pantalla de controles, el juego no los recibe. */
export const controlsCapture = { on: false };

const CANON = new Set(ACTIONS.map((a) => a.key));

/**
 * Tecla física → tecla canónica que entiende el juego. null = no hace nada (es la tecla por defecto
 * de una acción que el jugador movió a otra parte).
 */
export function canonKey(code: string): string | null {
  const { keys } = useControls.getState();
  for (const a of ACTIONS) if (keys[a.id] === code) return a.key;
  return CANON.has(code) ? null : code;
}

/** Botón del control → tecla canónica (o null). */
export function canonPad(button: number): string | null {
  const { pad } = useControls.getState();
  for (const a of ACTIONS) if (pad[a.id] === button) return a.key;
  return null;
}

/** Botón asignado a una acción (para los botones que se mantienen: freno de mano y claxon). */
export const padOf = (id: ActionId) => useControls.getState().pad[id];
