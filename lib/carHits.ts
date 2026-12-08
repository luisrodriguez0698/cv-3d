"use client";

import { carState } from "@/lib/carState";
import { externalHit } from "@/lib/fxState";
import { onMPEvent, sendSignal } from "@/lib/multiplayer";

/**
 * Choques entre jugadores con física de verdad: cuenta la velocidad y el peso de los dos coches.
 * Cada jugador manda en su propio coche: quien detecta el choque calcula su rebote y le avisa al
 * otro cuánto le toca a él (por si en su pantalla, por la latencia, no llegaron a tocarse).
 * Si los dos lo detectan, cada uno aplica solo el suyo (no se duplica).
 */

/** Movimiento estimado de cada coche ajeno (lo actualiza RemoteCars cada fotograma). */
export const remoteMotion = new Map<string, { x: number; y: number; z: number; vx: number; vz: number; mass: number }>();
/** Cuerpo de Rapier → id del jugador. */
export const remoteByHandle = new Map<number, string>();

/** Rebote: 0 = se quedan pegados, 1 = rebote perfecto. Los coches se deforman y rebotan poco. */
const RESTITUTION = 0.35;
/** Mismo criterio que los choques contra muros: por debajo de este cambio de velocidad no hay daño. */
const DAMAGE_FROM = 5;
const DAMAGE_PER_MS = 2.2;
/** Ventana en la que un mismo choque no se cuenta dos veces. */
const SAME_HIT_MS = 450;

const lastHit = new Map<string, number>();

const damageFor = (dv: number) => Math.max(0, dv - DAMAGE_FROM) * DAMAGE_PER_MS;

function hurt(amount: number, fromX: number, fromZ: number) {
  if (amount <= 0.5) return;
  externalHit.amount = Math.max(externalHit.amount, amount);
  externalHit.from.set(fromX, carState.position.y, fromZ);
}

/**
 * Choque detectado aquí contra el coche `id`. Devuelve el cambio de velocidad del coche propio
 * (lo aplica Car) o null si no corresponde (se separaban, o ya se contó).
 */
export function resolveContact(id: string, myMass: number): { dvx: number; dvz: number } | null {
  const o = remoteMotion.get(id);
  if (!o) return null;
  const now = performance.now();
  if (now - (lastHit.get(id) ?? -1e9) < SAME_HIT_MS) return null;
  const me = carState.position;
  let nx = me.x - o.x;
  let nz = me.z - o.z;
  const len = Math.hypot(nx, nz) || 1;
  nx /= len;
  nz /= len;
  const v = carState.velocity;
  // Velocidad de acercamiento sobre la línea entre los dos coches (negativa = se acercan).
  const vn = (v.x - o.vx) * nx + (v.z - o.vz) * nz;
  if (vn > -0.3) return null;
  lastHit.set(id, now);
  // Impulso de un choque entre dos masas: el más pesado y el más lento se llevan menos.
  const j = (-(1 + RESTITUTION) * vn) / (1 / myMass + 1 / o.mass);
  const mine = j / myMass;
  const theirs = j / o.mass;
  // El daño propio sale del cambio de velocidad propio (igual que contra un muro).
  hurt(damageFor(mine), o.x, o.z);
  sendSignal(id, { type: "hit", dvx: -nx * theirs, dvz: -nz * theirs, x: me.x, z: me.z });
  return { dvx: nx * mine, dvz: nz * mine };
}

if (typeof window !== "undefined") {
  onMPEvent((e) => {
    if (e.t !== "sig" || !e.from) return;
    const d = e.d as { type?: string; dvx?: number; dvz?: number; x?: number; z?: number };
    if (d.type !== "hit" || typeof d.dvx !== "number" || typeof d.dvz !== "number") return;
    const now = performance.now();
    // Ya lo resolví yo con mi propia detección.
    if (now - (lastHit.get(e.from) ?? -1e9) < SAME_HIT_MS) return;
    lastHit.set(e.from, now);
    const dvx = Math.max(-40, Math.min(40, d.dvx));
    const dvz = Math.max(-40, Math.min(40, d.dvz));
    carState.hitPush = { dvx: carState.hitPush.dvx + dvx, dvz: carState.hitPush.dvz + dvz };
    hurt(damageFor(Math.hypot(dvx, dvz)), d.x ?? carState.position.x, d.z ?? carState.position.z);
  });
}
