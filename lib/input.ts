/**
 * Estado de entrada compartido (teclado, joystick táctil, botones en pantalla).
 * Es un objeto mutable fuera de React para leerlo en cada paso de física sin re-renderizar.
 */
export interface DriveInput {
  /** -1 (marcha atrás) … 1 (acelerar). */
  throttle: number;
  /** -1 (derecha) … 1 (izquierda). */
  steer: number;
  handbrake: boolean;
  /** Se pone a true un frame cuando se pide reiniciar el coche (R). */
  resetRequested: boolean;
}

export const input: DriveInput = { throttle: 0, steer: 0, handbrake: false, resetRequested: false };

/** Teclas actualmente pulsadas (teclado). */
export const keys = new Set<string>();

/** Valores del joystick táctil (los escribe el joystick de la Fase 4). */
export const touch = { throttle: 0, steer: 0, handbrake: false, active: false, horn: false };

/** ¿Está sonando el claxon? (tecla B o botón táctil). */
export const hornPressed = () => keys.has("KeyB") || touch.horn;

const FORWARD = ["KeyW", "ArrowUp"];
const BACK = ["KeyS", "ArrowDown"];
const LEFT = ["KeyA", "ArrowLeft"];
const RIGHT = ["KeyD", "ArrowRight"];

const pressed = (codes: string[]) => codes.some((c) => keys.has(c));

/** Combina teclado y táctil en `input`. Se llama una vez por paso de física. */
export function sampleInput(): DriveInput {
  const kThrottle = (pressed(FORWARD) ? 1 : 0) - (pressed(BACK) ? 1 : 0);
  const kSteer = (pressed(LEFT) ? 1 : 0) - (pressed(RIGHT) ? 1 : 0);
  input.throttle = touch.active ? touch.throttle : kThrottle;
  input.steer = touch.active ? touch.steer : kSteer;
  input.handbrake = keys.has("Space") || touch.handbrake;
  return input;
}
