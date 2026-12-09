import { useControls } from "@/lib/controls";

/**
 * Control de consola (Xbox / PlayStation / genérico con mapeo estándar) por la Gamepad API.
 * Funciona en PC y en móvil (Bluetooth o USB). `useGamepad` lo lee en cada fotograma y deja aquí
 * los ejes; los botones se traducen a las mismas teclas que el teclado.
 */
export const pad = {
  /** Hay un control conectado y en uso. */
  active: false,
  /** RT − LT (−1..1, analógico). */
  throttle: 0,
  /** Stick izquierdo: +1 = izquierda (como `input.steer`). */
  steer: 0,
  /** Stick izquierdo vertical, para inclinar en el aire: +1 = adelante (morro abajo). */
  pitch: 0,
  /** A mantenido: acrobacias en el aire. */
  trick: false,
  /** B mantenido: claxon. */
  horn: false,
  /** Índice del control activo (para la vibración). */
  index: -1,
};

type Actuator = { playEffect?: (type: string, params: Record<string, number>) => Promise<unknown> };

/** Vibración (si el control y el navegador la soportan). Magnitudes 0..1. */
export function rumble(strong: number, weak: number, ms: number) {
  if (!useControls.getState().vibration) return;
  if (!pad.active || pad.index < 0 || typeof navigator === "undefined" || !navigator.getGamepads) return;
  const gp = navigator.getGamepads()[pad.index];
  const act = (gp as unknown as { vibrationActuator?: Actuator } | null)?.vibrationActuator;
  act?.playEffect?.("dual-rumble", { duration: ms, startDelay: 0, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) })?.catch(() => {});
}
