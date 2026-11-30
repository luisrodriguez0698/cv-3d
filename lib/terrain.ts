/**
 * Altura del terreno: colinas suaves, cordillera alrededor de la isla y playa.
 * Carreteras, plaza, zonas, rampas y objetos quedan planos (con transición suave).
 * La MISMA función alimenta la malla visual y la física (heightfield), así coinciden.
 */
import { ISLAND_RADIUS, PLAZA_RADIUS, RADIAL_ROADS, RAMPS, RING_RADIUS, ROAD_WIDTH, ZONES, ZONE_PAD_RADIUS, PROP_SPOTS } from "@/lib/world";

export const TERRAIN_SIZE = 380;
export const TERRAIN_SEGMENTS = 150;
export const BEACH_START = ISLAND_RADIUS - 2;

// ── Ruido determinista ─────────────────────────────────────────

function hash(x: number, z: number) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function valueNoise(x: number, z: number) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi);
  const b = hash(xi + 1, zi);
  const c = hash(xi, zi + 1);
  const d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Ruido fractal (0..1). */
function fbm(x: number, z: number, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, z * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const abx = bx - ax;
  const abz = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / (abx * abx + abz * abz)));
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

/** Distancia (m) hasta la zona plana más cercana; ≤ 0 significa "dentro de lo plano". */
function flatDistance(x: number, z: number) {
  const r = Math.hypot(x, z);
  let d = r - (PLAZA_RADIUS + 3);
  // Carretera circular con sus arcenes y objetos.
  d = Math.min(d, Math.abs(r - RING_RADIUS) - (ROAD_WIDTH / 2 + 5));
  // Carreteras radiales: farolas, pilares de la línea del tiempo y cajas a sus lados.
  for (const road of RADIAL_ROADS) d = Math.min(d, distToSegment(x, z, road.from[0], road.from[1], road.to[0], road.to[1]) - 11);
  for (const zone of ZONES) d = Math.min(d, Math.hypot(x - zone.position[0], z - zone.position[1]) - (ZONE_PAD_RADIUS + 2));
  for (const ramp of RAMPS) d = Math.min(d, Math.hypot(x - ramp.position[0], z - ramp.position[1]) - 9);
  for (const p of PROP_SPOTS) d = Math.min(d, Math.hypot(x - p[0], z - p[1]) - 5);
  return d;
}

/** Altura de colinas y montañas (sin la playa). */
function reliefAt(x: number, z: number) {
  const r = Math.hypot(x, z);
  const mask = smoothstep(2, 20, flatDistance(x, z));
  if (mask <= 0) return 0;
  // Colinas onduladas en el interior.
  const hills = Math.max(0, fbm(x * 0.016 + 3.1, z * 0.016 - 7.4) - 0.3) * 17;
  // Cordillera hacia el borde de la isla (los valles de las zonas quedan planos por la máscara).
  const ridge = smoothstep(104, 132, r) * (9 + fbm(x * 0.028 + 11, z * 0.028 + 5) * 16);
  // Se suaviza al llegar a la playa.
  const shore = 1 - smoothstep(136, BEACH_START, r);
  return (hills + ridge) * mask * shore;
}

/** Altura final del terreno en (x, z). */
export function heightAt(x: number, z: number) {
  const r = Math.hypot(x, z);
  const relief = reliefAt(x, z);
  if (r < BEACH_START) return relief;
  const wobble = Math.sin(x * 0.07) * Math.cos(z * 0.06) * 0.6;
  return Math.max(-(r - BEACH_START) * 0.22 + wobble * Math.min(1, (r - BEACH_START) / 10), -7) + relief;
}

/**
 * Alturas para el heightfield de Rapier.
 * Orden comprobado en simulación: índice = fila + columna·(N+1); filas → Z, columnas → X.
 */
export function heightfieldData() {
  const n = TERRAIN_SEGMENTS;
  const heights = new Float32Array((n + 1) * (n + 1));
  for (let col = 0; col <= n; col++) {
    const x = -TERRAIN_SIZE / 2 + (col / n) * TERRAIN_SIZE;
    for (let row = 0; row <= n; row++) {
      const z = -TERRAIN_SIZE / 2 + (row / n) * TERRAIN_SIZE;
      heights[row + col * (n + 1)] = heightAt(x, z);
    }
  }
  return { n, heights };
}
