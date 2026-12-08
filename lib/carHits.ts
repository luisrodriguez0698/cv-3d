"use client";

import { carState } from "@/lib/carState";
import { externalHit } from "@/lib/fxState";
import { gameAudio } from "@/lib/audio";
import { rumble } from "@/lib/gamepad";
import { onMPEvent, sendSignal } from "@/lib/multiplayer";

/**
 * Choques entre jugadores con física de verdad: cuenta la velocidad, el peso y POR DÓNDE se pegan
 * (de lado empuja de lado, por detrás empuja hacia delante, en una esquina hace girar el coche).
 * Cada jugador manda en su propio coche: quien detecta el choque calcula su rebote y le avisa al
 * otro cuánto le toca a él (por si en su pantalla, por la latencia, no llegaron a tocarse).
 * Si los dos lo detectan, cada uno aplica solo el suyo (no se duplica).
 */

/** Movimiento estimado de cada coche ajeno (lo actualiza RemoteCars cada fotograma). */
export const remoteMotion = new Map<string, { x: number; y: number; z: number; vx: number; vz: number; yaw: number; mass: number }>();
/**
 * Empujón local al coche ajeno (estilo carritos chocones): en MI pantalla sale disparado al instante
 * (sin esperar a que llegue su siguiente estado) y, durante `ghostUntil`, no hace de muro.
 */
export const remoteKick = new Map<string, { vx: number; vz: number; w: number; ghostUntil: number }>();
/** Cuerpo de Rapier → id del jugador. */
export const remoteByHandle = new Map<number, string>();

/** Rebote: 0 = se quedan pegados, 1 = rebote perfecto. Alto, como carritos chocones. */
const RESTITUTION = 0.75;
const BUMPER_RESTITUTION = 0.95;
/** Mismo criterio que los choques contra muros: por debajo de este cambio de velocidad no hay daño. */
const DAMAGE_FROM = 5;
const DAMAGE_PER_MS = 2.2;
/** Medidas de la caja de un coche (medio ancho y medio largo, m) y su inercia de giro. */
const HALF_W = 1.0;
const HALF_L = 2.05;
const INERTIA_Y = 200;
/** Cuánto del giro físico se aplica (el coche es ligero: entero sería un trompo) y su tope (rad/s). */
const SPIN = 0.3;
const MAX_SPIN = 3;
/** Ventana en la que un mismo choque no se cuenta dos veces. */
const SAME_HIT_MS = 400;

const lastHit = new Map<string, number>();

const damageFor = (dv: number) => Math.max(0, dv - DAMAGE_FROM) * DAMAGE_PER_MS;
const clampSpin = (w: number) => Math.max(-MAX_SPIN, Math.min(MAX_SPIN, w));

/** Golpe que se siente: sonido, temblor de cámara y vibración del mando (aunque no haya daño). */
function feel(dv: number) {
  if (dv < 0.8) return;
  gameAudio.impact(Math.min(1.2, dv / 10));
  carState.shake = Math.max(carState.shake, Math.min(1, dv / 14));
  rumble(Math.min(1, dv / 10), Math.min(1, dv / 7), 120 + Math.min(300, dv * 25));
}

function hurt(amount: number, fromX: number, fromZ: number) {
  if (amount <= 0.5) return;
  externalHit.amount = Math.max(externalHit.amount, amount);
  externalHit.from.set(fromX, carState.position.y, fromZ);
}

/**
 * Choque detectado aquí contra el coche `id`. Devuelve el cambio de velocidad y de giro del coche
 * propio (lo aplica Car) o null si no corresponde (se separaban, o ya se contó).
 */
export function resolveContact(id: string, myMass: number): { dvx: number; dvz: number; dw: number } | null {
  const o = remoteMotion.get(id);
  if (!o) return null;
  const now = performance.now();
  if (now - (lastHit.get(id) ?? -1e9) < SAME_HIT_MS) return null;
  const me = carState.position;
  // Mi centro visto desde el coche ajeno (su caja: X = ancho, Z = largo).
  const c = Math.cos(o.yaw);
  const s = Math.sin(o.yaw);
  const rx = me.x - o.x;
  const rz = me.z - o.z;
  const lx = rx * c - rz * s;
  const lz = rx * s + rz * c;
  // Cara de su caja por la que entro: de lado o por delante/detrás.
  let nlx = 0;
  let nlz = 0;
  if (Math.abs(lx) / HALF_W > Math.abs(lz) / HALF_L) nlx = Math.sign(lx) || 1;
  else nlz = Math.sign(lz) || 1;
  // Normal en el mundo (de él hacia mí) y punto de contacto aproximado sobre su caja.
  const nx = nlx * c + nlz * s;
  const nz = -nlx * s + nlz * c;
  const plx = nlx !== 0 ? nlx * HALF_W : Math.max(-HALF_W, Math.min(HALF_W, lx));
  const plz = nlz !== 0 ? nlz * HALF_L : Math.max(-HALF_L, Math.min(HALF_L, lz));
  const px = o.x + plx * c + plz * s;
  const pz = o.z - plx * s + plz * c;

  const v = carState.velocity;
  // Velocidad de acercamiento sobre la normal (negativa = se acercan).
  const vn = (v.x - o.vx) * nx + (v.z - o.vz) * nz;
  if (vn > -0.3) return null;
  lastHit.set(id, now);
  // Impulso de un choque entre dos masas: el más pesado y el más lento se llevan menos.
  // "Solo empujones" (sin vida): rebote de carritos chocones, más fuerte.
  const e = carState.noDamage ? BUMPER_RESTITUTION : RESTITUTION;
  const j = (-(1 + e) * vn) / (1 / myMass + 1 / o.mass);
  const mine = j / myMass;
  const theirs = j / o.mass;
  // Giro: el impulso aplicado lejos del centro hace girar (golpe en la esquina = trompo).
  // (r × J).y = rz·Jx − rx·Jz
  const myW = clampSpin((((pz - me.z) * nx - (px - me.x) * nz) * j * SPIN) / INERTIA_Y);
  const theirW = clampSpin((((pz - o.z) * -nx - (px - o.x) * -nz) * j * SPIN) / INERTIA_Y);
  feel(mine);
  hurt(damageFor(mine), o.x, o.z);
  // En mi pantalla, el otro sale empujado ya (y deja de ser un muro unos instantes: así no me frena en seco).
  remoteKick.set(id, { vx: -nx * theirs, vz: -nz * theirs, w: theirW, ghostUntil: now + 350 });
  sendSignal(id, { type: "hit", dvx: -nx * theirs, dvz: -nz * theirs, dw: theirW, x: me.x, z: me.z });
  return { dvx: nx * mine, dvz: nz * mine, dw: myW };
}

if (typeof window !== "undefined") {
  onMPEvent((e) => {
    if (e.t !== "sig" || !e.from) return;
    const d = e.d as { type?: string; dvx?: number; dvz?: number; dw?: number; x?: number; z?: number };
    if (d.type !== "hit" || typeof d.dvx !== "number" || typeof d.dvz !== "number") return;
    const now = performance.now();
    // Ya lo resolví yo con mi propia detección.
    if (now - (lastHit.get(e.from) ?? -1e9) < SAME_HIT_MS) return;
    lastHit.set(e.from, now);
    const dvx = Math.max(-40, Math.min(40, d.dvx));
    const dvz = Math.max(-40, Math.min(40, d.dvz));
    const dw = typeof d.dw === "number" ? clampSpin(d.dw) : 0;
    carState.hitPush = { dvx: carState.hitPush.dvx + dvx, dvz: carState.hitPush.dvz + dvz, dw: carState.hitPush.dw + dw };
    // Su coche no hace de muro un instante en mi pantalla (si no, el empujón me estrella contra él).
    remoteKick.set(e.from, { vx: 0, vz: 0, w: 0, ghostUntil: now + 350 });
    const dv = Math.hypot(dvx, dvz);
    feel(dv);
    hurt(damageFor(dv), d.x ?? carState.position.x, d.z ?? carState.position.z);
  });
}
