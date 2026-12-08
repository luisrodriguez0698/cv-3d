/**
 * Mundo de carreras: un mapa aparte, lejos de la isla (centrado en ARENA.center), con tres zonas
 * y un circuito largo en cada una:
 *  - Bosque (oeste): tierra, pinos y un vado de agua.
 *  - Cañón Rojo (este): arena, mesetas y saltos.
 *  - Montaña (norte): asfalto entre rocas y nieve.
 * El relieve se calcula una vez en una rejilla (2.5 m) con las pistas ya talladas (con bermas en
 * los bordes para no salirse a la primera); heightAt de lib/terrain consulta esta rejilla cuando
 * el punto cae dentro del mapa.
 */

export const ARENA = {
  /** Centro del mapa en coordenadas del mundo (muy lejos de la isla: nunca se mezclan). */
  center: [4000, 0] as [number, number],
  /** Lado del mapa (m). */
  size: 1400,
  /** Resolución de la rejilla de alturas (m). */
  cell: 2.5,
  /** Media anchura del camino (m). */
  road: 7,
};
export const ARENA_HALF = ARENA.size / 2;
const N = Math.round(ARENA.size / ARENA.cell); // celdas por lado
export const ARENA_GRID = N + 1; // vértices por lado

export type Biome = "bosque" | "canon" | "montana";
export type ArenaTrackId = "bosque" | "canon" | "montana";

export interface ArenaTrack {
  id: ArenaTrackId;
  biome: Biome;
  name: string;
  emoji: string;
  desc: string;
  /** Puntos del trazado (mundo), cada ≈5 m, circuito cerrado. */
  path: [number, number][];
  /** Altura del camino en cada punto del trazado. */
  pathH: number[];
  /** Largo de una vuelta (m). */
  length: number;
  start: { position: [number, number]; yaw: number };
  checkpoints: [number, number][];
  /** Saltos (índices del trazado donde está el borde de la rampa). */
  jumps: number[];
  /** Vados con agua. */
  fords: { position: [number, number]; radius: number; level: number }[];
}

// ── Utilidades ───────────────────────────────────────────────────

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function hash(x: number, y: number) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x: number, y: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v) * 2 - 1;
}
function fbm(x: number, y: number, oct = 4) {
  let s = 0;
  let amp = 0.5;
  let f = 1;
  for (let i = 0; i < oct; i++) {
    s += vnoise(x * f, y * f) * amp;
    f *= 2.03;
    amp *= 0.5;
  }
  return s;
}

/** Peso de cada zona en (lx, lz) locales (suman ≈1). */
export function biomeWeights(lx: number, lz: number) {
  const mont = 1 - smooth(-200, -120, lz);
  const east = smooth(-60, 60, lx);
  return { montana: mont, canon: (1 - mont) * east, bosque: (1 - mont) * (1 - east) };
}

/** Relieve natural (sin pistas), coordenadas locales. */
function baseHeight(lx: number, lz: number) {
  const w = biomeWeights(lx, lz);
  // Bosque: lomas suaves.
  const forest = fbm(lx / 180, lz / 180) * 16 + fbm(lx / 60, lz / 60, 2) * 3;
  // Cañón: dunas en crestas + mesetas planas de cima.
  const dunes = Math.abs(Math.sin(lx / 38 + Math.sin(lz / 70) * 1.4)) * 4 + fbm(lx / 150, lz / 150) * 8;
  const mesa = smooth(0.25, 0.32, fbm(lx / 120 + 9, lz / 120 - 4, 3)) * 18;
  const canyon = dunes + mesa;
  // Montaña: relieve fuerte con crestas.
  const ridge = (1 - Math.abs(fbm(lx / 220 + 3, lz / 220 + 1))) * 34 + fbm(lx / 70, lz / 70, 3) * 6 - 6;
  let h = forest * w.bosque + canyon * w.canon + ridge * w.montana;
  // Borde del mapa: cordillera que lo encierra.
  const edge = Math.max(Math.abs(lx), Math.abs(lz));
  h += smooth(ARENA_HALF - 110, ARENA_HALF - 10, edge) * 70;
  return h;
}

// ── Trazados ────────────────────────────────────────────────────

/** Spline cerrada (Catmull-Rom) muestreada cada `step` m. */
function closedSpline(ctrl: [number, number][], step = 5): [number, number][] {
  const dense: [number, number][] = [];
  const n = ctrl.length;
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[(i - 1 + n) % n]!;
    const p1 = ctrl[i]!;
    const p2 = ctrl[(i + 1) % n]!;
    const p3 = ctrl[(i + 2) % n]!;
    for (let k = 0; k < 24; k++) {
      const t = k / 24;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      dense.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  // Remuestreo a distancia constante.
  const out: [number, number][] = [dense[0]!];
  let acc = 0;
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1]!;
    const b = dense[i % dense.length]!;
    const seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let pos = 0;
    while (acc + (seg - pos) >= step) {
      pos += step - acc;
      const t = pos / seg;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      acc = 0;
    }
    acc += seg - pos;
  }
  if (Math.hypot(out[0]![0] - out.at(-1)![0], out[0]![1] - out.at(-1)![1]) < step * 0.5) out.pop();
  return out;
}

/** Vuelta irregular alrededor de un centro (puntos de control). */
function loopCtrl(cx: number, cz: number, rx: number, rz: number, seed: number, count = 14, wobble = 0.26): [number, number][] {
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    const r = 1 + (hash(i * 3.1 + seed, seed * 1.7) - 0.5) * 2 * wobble;
    return [cx + Math.cos(a) * rx * r, cz + Math.sin(a) * rz * r];
  });
}

interface TrackDef {
  id: ArenaTrackId;
  biome: Biome;
  name: string;
  emoji: string;
  desc: string;
  ctrl: [number, number][];
  /** Fracciones de la vuelta con salto. */
  jumps: number[];
  /** Fracciones de la vuelta con vado de agua. */
  fords: number[];
}

const DEFS: TrackDef[] = [
  { id: "bosque", biome: "bosque", name: "Bosque de pinos", emoji: "🌲", desc: "Tierra entre pinos, lomas y un vado de agua", ctrl: loopCtrl(-330, 180, 250, 205, 11), jumps: [0.33, 0.71], fords: [0.52] },
  { id: "canon", biome: "canon", name: "Cañón Rojo", emoji: "🏜️", desc: "Arena, mesetas y saltos largos", ctrl: loopCtrl(330, 180, 250, 205, 23, 15, 0.3), jumps: [0.2, 0.45, 0.8], fords: [] },
  { id: "montana", biome: "montana", name: "Paso de montaña", emoji: "🏔️", desc: "Asfalto, curvas cerradas, rocas y nieve", ctrl: loopCtrl(0, -365, 320, 190, 37, 16, 0.28), jumps: [0.62], fords: [] },
];

const JUMP_LEN = 20;
const JUMP_H = 3.2;
const FORD_LEN = 60;

/** Media móvil circular. */
function smoothCircular(v: number[], win: number) {
  const n = v.length;
  const out = new Array<number>(n);
  let sum = 0;
  for (let k = -win; k <= win; k++) sum += v[(k + n) % n]!;
  for (let i = 0; i < n; i++) {
    out[i] = sum / (win * 2 + 1);
    sum += v[(i + win + 1) % n]! - v[(i - win + n) % n]!;
  }
  return out;
}

function buildTrack(def: TrackDef): ArenaTrack {
  const local = closedSpline(def.ctrl, 5);
  const n = local.length;
  // Altura del camino: el terreno suavizado (sin baches) y sin pendientes imposibles.
  let h = local.map(([x, z]) => baseHeight(x, z));
  h = smoothCircular(smoothCircular(h, 14), 10);
  // Saltos: rampa que sube y corta de golpe (se vuela), con aterrizaje plano.
  const jumps = def.jumps.map((f) => Math.round(f * n) % n);
  const pathH = h.slice();
  const steps = Math.round(JUMP_LEN / 5);
  for (const j of jumps) for (let k = 0; k <= steps; k++) pathH[(j - steps + k + n) % n]! += (k / steps) * JUMP_H;
  // Vados: el camino baja y queda bajo el agua unos centímetros.
  const fords: ArenaTrack["fords"] = [];
  for (const f of def.fords) {
    const c = Math.round(f * n) % n;
    const level = h[c]! - 0.6;
    const half = Math.round(FORD_LEN / 2 / 5);
    for (let k = -half - 6; k <= half + 6; k++) {
      const i = (c + k + n) % n;
      const w = 1 - smooth(half, half + 6, Math.abs(k));
      pathH[i] = lerp(pathH[i]!, level - 0.45, w);
    }
    const [x, z] = local[c]!;
    fords.push({ position: [x + ARENA.center[0], z + ARENA.center[1]], radius: 34, level });
  }
  const path = local.map(([x, z]) => [x + ARENA.center[0], z + ARENA.center[1]] as [number, number]);
  let length = 0;
  for (let i = 0; i < n; i++) length += Math.hypot(path[(i + 1) % n]![0] - path[i]![0], path[(i + 1) % n]![1] - path[i]![1]);
  // Salida en el tramo más recto cerca del índice 0 (aquí basta el 0) y 9 checkpoints repartidos.
  const s0 = 0;
  const yaw = Math.atan2(path[(s0 + 2) % n]![0] - path[s0]![0], path[(s0 + 2) % n]![1] - path[s0]![1]);
  const CPS = 9;
  const checkpoints: [number, number][] = [];
  for (let k = 1; k <= CPS; k++) {
    let i = Math.round((k / (CPS + 1)) * n);
    // Que ningún checkpoint caiga encima de un salto o de un vado.
    while (jumps.some((j) => (i - j + n) % n < steps + 3 || (j - i + n) % n < 4)) i = (i + 3) % n;
    checkpoints.push(path[i]!);
  }
  checkpoints.push(path[s0]!);
  return { id: def.id, biome: def.biome, name: def.name, emoji: def.emoji, desc: def.desc, path, pathH, length, start: { position: path[s0]!, yaw }, checkpoints, jumps, fords };
}

// ── Rejilla de alturas (perezosa: solo se calcula al entrar al mundo de carreras) ──

let tracks: Record<ArenaTrackId, ArenaTrack> | null = null;
let grid: Float32Array | null = null;
/** Distancia al camino más cercano (para colores, árboles y bermas). */
let roadDist: Float32Array | null = null;

export function arenaTracks(): Record<ArenaTrackId, ArenaTrack> {
  if (!tracks) tracks = Object.fromEntries(DEFS.map((d) => [d.id, buildTrack(d)])) as Record<ArenaTrackId, ArenaTrack>;
  return tracks;
}

const idx = (col: number, row: number) => row * ARENA_GRID + col;

function buildGrid() {
  const t = arenaTracks();
  const G = ARENA_GRID;
  const h = new Float32Array(G * G);
  const dist = new Float32Array(G * G).fill(1e9);
  const roadH = new Float32Array(G * G);
  const cx = ARENA.center[0];
  const cz = ARENA.center[1];
  for (let row = 0; row < G; row++) {
    const lz = -ARENA_HALF + row * ARENA.cell;
    for (let col = 0; col < G; col++) h[idx(col, row)] = baseHeight(-ARENA_HALF + col * ARENA.cell, lz);
  }
  // Distancia a los caminos: se "pinta" cada tramo solo en las celdas cercanas (rápido).
  const reach = ARENA.road + 18;
  for (const tr of Object.values(t)) {
    const n = tr.path.length;
    for (let i = 0; i < n; i++) {
      const ax = tr.path[i]![0] - cx;
      const az = tr.path[i]![1] - cz;
      const bx = tr.path[(i + 1) % n]![0] - cx;
      const bz = tr.path[(i + 1) % n]![1] - cz;
      const ha = tr.pathH[i]!;
      const hb = tr.pathH[(i + 1) % n]!;
      const c0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach + ARENA_HALF) / ARENA.cell));
      const c1 = Math.min(G - 1, Math.ceil((Math.max(ax, bx) + reach + ARENA_HALF) / ARENA.cell));
      const r0 = Math.max(0, Math.floor((Math.min(az, bz) - reach + ARENA_HALF) / ARENA.cell));
      const r1 = Math.min(G - 1, Math.ceil((Math.max(az, bz) + reach + ARENA_HALF) / ARENA.cell));
      const dx = bx - ax;
      const dz = bz - az;
      const len2 = dx * dx + dz * dz || 1;
      for (let row = r0; row <= r1; row++) {
        const pz = -ARENA_HALF + row * ARENA.cell;
        for (let col = c0; col <= c1; col++) {
          const px = -ARENA_HALF + col * ARENA.cell;
          const s = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2));
          const d = Math.hypot(px - (ax + dx * s), pz - (az + dz * s));
          const k = idx(col, row);
          if (d < dist[k]!) {
            dist[k] = d;
            roadH[k] = ha + (hb - ha) * s;
          }
        }
      }
    }
  }
  // Tallado: camino plano, arcén, berma y transición al terreno.
  const flat = ARENA.road + 1.5;
  const berm = 11;
  for (let k = 0; k < G * G; k++) {
    const d = dist[k]!;
    if (d > flat + berm + 4) continue;
    const rh = roadH[k]!;
    if (d <= flat) {
      h[k] = rh;
      continue;
    }
    const x = (d - flat) / berm;
    const blend = smooth(0, 1, x);
    const bump = x < 0.7 ? Math.sin((x / 0.7) * Math.PI) * 1.5 : 0;
    h[k] = lerp(rh, h[k]!, blend) + bump;
  }
  // Charcas de los vados (el camino ya baja; alrededor se hace un cuenco con agua).
  for (const tr of Object.values(t))
    for (const f of tr.fords) {
      const fx = f.position[0] - cx;
      const fz = f.position[1] - cz;
      const c0 = Math.max(0, Math.floor((fx - f.radius + ARENA_HALF) / ARENA.cell));
      const c1 = Math.min(G - 1, Math.ceil((fx + f.radius + ARENA_HALF) / ARENA.cell));
      const r0 = Math.max(0, Math.floor((fz - f.radius + ARENA_HALF) / ARENA.cell));
      const r1 = Math.min(G - 1, Math.ceil((fz + f.radius + ARENA_HALF) / ARENA.cell));
      for (let row = r0; row <= r1; row++)
        for (let col = c0; col <= c1; col++) {
          const k = idx(col, row);
          const d = Math.hypot(-ARENA_HALF + col * ARENA.cell - fx, -ARENA_HALF + row * ARENA.cell - fz);
          if (d > f.radius) continue;
          const bowl = f.level - 1.4 * (1 - (d / f.radius) ** 2);
          // El camino se queda como está (vado); el resto se hunde.
          if (dist[k]! > flat) h[k] = Math.min(h[k]!, bowl);
        }
    }
  grid = h;
  roadDist = dist;
}

export function arenaReady() {
  return grid !== null;
}
export function ensureArena() {
  if (!grid) buildGrid();
}

/** ¿(x, z) del mundo cae dentro del mapa de carreras? */
export function inArena(x: number, z: number) {
  return Math.abs(x - ARENA.center[0]) <= ARENA_HALF + 200 && Math.abs(z - ARENA.center[1]) <= ARENA_HALF + 200;
}

function sample(arr: Float32Array, x: number, z: number) {
  const fx = Math.min(ARENA_GRID - 1.001, Math.max(0, (x - ARENA.center[0] + ARENA_HALF) / ARENA.cell));
  const fz = Math.min(ARENA_GRID - 1.001, Math.max(0, (z - ARENA.center[1] + ARENA_HALF) / ARENA.cell));
  const c = Math.floor(fx);
  const r = Math.floor(fz);
  const u = fx - c;
  const v = fz - r;
  // Mismos triángulos que el heightfield de Rapier no hacen falta: la rejilla es fina (2.5 m).
  const a = arr[idx(c, r)]!;
  const b = arr[idx(c + 1, r)]!;
  const cc = arr[idx(c, r + 1)]!;
  const d = arr[idx(c + 1, r + 1)]!;
  return lerp(lerp(a, b, u), lerp(cc, d, u), v);
}

export function arenaHeight(x: number, z: number) {
  ensureArena();
  return sample(grid!, x, z);
}
export function arenaRoadDistance(x: number, z: number) {
  ensureArena();
  return sample(roadDist!, x, z);
}
export function arenaGrid() {
  ensureArena();
  return grid!;
}

export function arenaWater(x: number, z: number): number | null {
  for (const tr of Object.values(arenaTracks())) for (const f of tr.fords) if (Math.hypot(x - f.position[0], z - f.position[1]) < f.radius) return f.level;
  return null;
}

export const ARENA_TRACK_IDS: ArenaTrackId[] = ["bosque", "canon", "montana"];

/** Pista cuyo suelo ya tiene física montada (lo pone ArenaPhysics; lo espera la pantalla de carga). */
export const arenaStatus = { physicsFor: null as ArenaTrackId | null };

/** Zona de un punto del mundo (para colores y vegetación). */
export function biomeAt(x: number, z: number): Biome {
  const w = biomeWeights(x - ARENA.center[0], z - ARENA.center[1]);
  return w.montana > 0.5 ? "montana" : w.canon > w.bosque ? "canon" : "bosque";
}

export { hash as arenaHash };
