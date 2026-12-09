import { pad } from "@/lib/gamepad";

/**
 * Estado de entrada compartido (teclado, joystick táctil, botones en pantalla).
 * Es un objeto mutable fuera de React para leerlo en cada paso de física sin re-renderizar.
 */
export interface DriveInput {
  /** -1 (marcha atrás) … 1 (acelerar). */
  throttle: number;
  /** -1 (derecha) … 1 (izquierda). */
  steer: number;
  /** Freno de mano (puesto con Espacio, o mantenido con el botón táctil). */
  handbrake: boolean;
  /** Espacio mantenido: en el aire, acrobacias. */
  trick: boolean;
  /** Se pone a true un frame cuando se pide reiniciar el coche (R). */
  resetRequested: boolean;
  /** En el aire: inclinar (+1 = morro abajo). Teclado: W/S; control: stick izquierdo vertical. */
  pitch: number;
}

export const input: DriveInput = { throttle: 0, steer: 0, handbrake: false, trick: false, resetRequested: false, pitch: 0 };

/** Con el menú de pausa abierto no se conduce (todo a cero). */
export const inputBlock = { on: false };

/** Freno de mano de palanca: Espacio lo pone y lo quita (no hay que mantenerlo). */
export const parking = { on: false };

/** Teclas actualmente pulsadas (teclado). */
export const keys = new Set<string>();

/** Valores del joystick táctil (los escribe el joystick de la Fase 4). */
export const touch = { throttle: 0, steer: 0, handbrake: false, active: false, horn: false };

/** Piloto automático (recorrido guiado): si está activo, sustituye al teclado y al táctil. */
export const autopilot = { active: false, throttle: 0, steer: 0, handbrake: false };

/** ¿Hay algún control de conducción pulsado por el jugador? */
export const manualDriving = () => touch.active || (pad.active && (Math.abs(pad.throttle) > 0.05 || Math.abs(pad.steer) > 0.05)) || ["KeyW", "KeyS", "KeyA", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].some((k) => keys.has(k));

/** ¿Está sonando el claxon? (tecla B o botón táctil). */
export const hornPressed = () => keys.has("KeyB") || touch.horn || pad.horn;

const FORWARD = ["KeyW", "ArrowUp"];
const BACK = ["KeyS", "ArrowDown"];
const LEFT = ["KeyA", "ArrowLeft"];
const RIGHT = ["KeyD", "ArrowRight"];

const pressed = (codes: string[]) => codes.some((c) => keys.has(c));

/**
 * El teclado no mide la fuerza: se simula con el tiempo que se mantiene la tecla. Un toque corto
 * acelera suave y, si se mantiene, llega a fondo (igual con el freno, algo más rápido).
 */
const RAMP = { start: 0.35, gasTime: 0.8, brakeTime: 0.45 };
const ramp = { gas: 0, brake: 0, last: 0 };

/** Combina teclado y táctil en `input`. Se llama una vez por paso de física. */
export function sampleInput(): DriveInput {
  if (inputBlock.on) {
    input.throttle = 0;
    input.steer = 0;
    input.pitch = 0;
    input.trick = false;
    input.handbrake = parking.on;
    return input;
  }
  if (autopilot.active) {
    input.throttle = autopilot.throttle;
    input.steer = autopilot.steer;
    input.handbrake = autopilot.handbrake;
    input.trick = autopilot.handbrake;
    input.pitch = 0;
    return input;
  }
  const now = performance.now();
  const dt = Math.min(0.1, Math.max(0, (now - ramp.last) / 1000));
  ramp.last = now;
  ramp.gas = pressed(FORWARD) ? Math.min(1, Math.max(RAMP.start, ramp.gas + dt / RAMP.gasTime)) : 0;
  ramp.brake = pressed(BACK) ? Math.min(1, Math.max(RAMP.start, ramp.brake + dt / RAMP.brakeTime)) : 0;
  const kThrottle = ramp.gas - ramp.brake;
  const kSteer = (pressed(LEFT) ? 1 : 0) - (pressed(RIGHT) ? 1 : 0);
  // Teclado y control se suman (el teclado manda si se usan los dos); el táctil va aparte.
  input.throttle = touch.active ? touch.throttle : kThrottle !== 0 ? kThrottle : pad.throttle;
  input.steer = touch.active ? touch.steer : kSteer !== 0 ? kSteer : pad.steer;
  input.handbrake = parking.on || touch.handbrake;
  input.trick = keys.has("Space") || touch.handbrake || pad.trick;
  input.pitch = touch.active ? touch.throttle : kThrottle !== 0 ? kThrottle : pad.pitch;
  return input;
}
