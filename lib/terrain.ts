/**
 * Altura del terreno: colinas suaves, cordillera alrededor de la isla y playa.
 * Carreteras, plaza, zonas, rampas y objetos quedan planos (con transición suave).
 * La MISMA función alimenta la malla visual y la física (heightfield), así coinciden.
 */
import { ARENA, ARENA_HALF, arenaHeight, arenaWater } from "@/lib/arena";
import { ISLAND_RADIUS, LOOKOUT, PLAZA_RADIUS, RADIAL_ROADS, RAMPS, RING_RADIUS, ROAD_WIDTH, TRAIL, ZONES, ZONE_PAD_RADIUS, PROP_SPOTS, CREEK, creekDistance, trailDistance, mudAt, SIERRA, SIERRA_ROAD, SIERRA_PLAZA, SIERRA_TRAIL, SUMMIT, polyNearest, riverNearest, DESERT, DESERT_ROAD, OASIS, MESAS } from "@/lib/world";

/** Cubre la isla, la sierra del suroeste y el desierto del este (≈2.8 m por celda). */
/** A partir de esta X empieza el mundo de carreras (ver lib/arena). */
const ARENA_X0 = ARENA.center[0] - ARENA_HALF - 300;
export const TERRAIN_SIZE = 610;
export const TERRAIN_SEGMENTS = 218;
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

/** Mínimo suave (redondea la unión entre la isla y la sierra). */
function smin(a: number, b: number, k: number) {
  const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / k));
  return b + (a - b) * h - k * h * (1 - h);
}

/**
 * "Radio efectivo": distancia al centro como si la tierra fuera solo la isla redonda. Dentro de
 * la sierra se mide respecto a su propio círculo, así playa y costa siguen la forma de la península.
 */
export function effectiveRadius(x: number, z: number) {
  const r = Math.hypot(x, z);
  const dc = Math.hypot(x - SIERRA.center[0], z - SIERRA.center[1]);
  const dd = Math.hypot(x - DESERT.center[0], z - DESERT.center[1]);
  return smin(smin(r, ISLAND_RADIUS - SIERRA.radius + dc, 18), ISLAND_RADIUS - DESERT.radius + dd, 18);
}

/** Cuánto "es desierto" el punto (0..1): pasado el cañón de la cordillera, dentro de la península. */
export function desertWeight(x: number, z: number) {
  const dd = Math.hypot(x - DESERT.center[0], z - DESERT.center[1]);
  if (dd > DESERT.radius + 30) return 0;
  return smoothstep(146, 170, Math.hypot(x, z)) * (1 - smoothstep(DESERT.radius + 5, DESERT.radius + 30, dd));
}

/** Dunas: crestas largas perpendiculares al viento, deformadas con ruido (0..≈7 m). */
function dunesAt(x: number, z: number) {
  const warp = fbm(x * 0.012 + 40, z * 0.012 - 9) * 6;
  const u = x * 0.93 + z * 0.37; // eje del viento
  const crest = Math.pow(0.5 + 0.5 * Math.sin(u * 0.085 + warp), 1.8);
  const size = 0.45 + fbm(x * 0.02 - 5, z * 0.02 + 12) * 0.9;
  return crest * 6 * size + fbm(x * 0.05, z * 0.05) * 1.2;
}

/**
 * Altura de las mesetas (rocas de cima plana y paredes casi verticales), con su rampa si la tienen.
 * `calm` (0..1) indica cuánto hay que aplanar las dunas alrededor de la rampa.
 */
function mesaAt(x: number, z: number) {
  let h = 0;
  let calm = 1;
  for (const m of MESAS) {
    const dx = x - m.position[0];
    const dz = z - m.position[1];
    const d = Math.hypot(dx, dz);
    if (d > m.radius + 40) continue;
    // Borde irregular: el radio cambia con el ángulo.
    const ang = Math.atan2(dz, dx);
    const rr = m.radius * (1 + 0.14 * Math.sin(ang * 3 + m.height) + 0.08 * Math.sin(ang * 7));
    let mh = m.height * (1 - smoothstep(rr - 0.5, rr + 2.5, d));
    // Talud de escombros al pie.
    mh = Math.max(mh, m.height * 0.25 * (1 - smoothstep(rr, rr + 6, d)));
    if (m.ramp) {
      const along = dx * m.ramp.dir[0] + dz * m.ramp.dir[1];
      const lat = Math.abs(-dx * m.ramp.dir[1] + dz * m.ramp.dir[0]);
      if (along > 0 && along < rr + m.ramp.length + 16) calm = Math.min(calm, smoothstep(m.ramp.width / 2 + 2, m.ramp.width / 2 + 14, lat));
      if (along > 0 && lat < m.ramp.width + 4) {
        const k = 1 - smoothstep(m.ramp.width / 2, m.ramp.width / 2 + 4, lat);
        const rampH = m.height * Math.max(0, Math.min(1, 1 - (along - rr + 1) / m.ramp.length));
        mh = Math.max(mh, rampH * k);
      }
    }
    h = Math.max(h, mh);
  }
  return { h, calm };
}

/**
 * Relieve del desierto: suelo de arena con dunas (que se aplanan junto a la pista y el oasis)
 * y mesetas encima.
 */
function desertRelief(x: number, z: number) {
  const road = polyNearest(DESERT_ROAD.points, x, z);
  const rh = DESERT_ROAD.width / 2;
  const doasis = Math.hypot(x - OASIS.position[0], z - OASIS.position[1]);
  const calm = Math.min(smoothstep(rh + 2, rh + 16, road.d), smoothstep(OASIS.plaza, OASIS.plaza + 14, doasis));
  const mesa = mesaAt(x, z);
  const dunes = dunesAt(x, z) * Math.min(calm, mesa.calm);
  return Math.max(DESERT.floor + dunes, mesa.h);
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
  // Sierra: picos más altos (con nieve) en la península.
  const dc = Math.hypot(x - SIERRA.center[0], z - SIERRA.center[1]);
  const sierra = dc < SIERRA.radius ? (1 - smoothstep(SIERRA.radius - 30, SIERRA.radius - 6, dc)) * Math.max(0, fbm(x * 0.021 + 7.7, z * 0.021 - 3.3) - 0.32) * 48 : 0;
  // Se suaviza al llegar a la playa.
  const shore = 1 - smoothstep(136, BEACH_START, effectiveRadius(x, z));
  let relief = (hills + ridge + sierra) * mask;
  // Desierto: dunas y mesetas en lugar de colinas y cordillera.
  const wd = r > 140 ? desertWeight(x, z) : 0;
  if (wd > 0) relief += (desertRelief(x, z) - relief) * wd;
  return relief * shore;
}

/** Altura del mirador: la de la cima natural. */
export const LOOKOUT_HEIGHT = reliefAt(LOOKOUT.position[0], LOOKOUT.position[1]);
const TRAIL_BOX = (() => {
  const xs = TRAIL.points.map((p) => p[0]);
  const zs = TRAIL.points.map((p) => p[1]);
  const m = TRAIL.width + 16;
  return { x0: Math.min(...xs) - m, x1: Math.max(...xs) + m, z0: Math.min(...zs) - m, z1: Math.max(...zs) + m };
})();

/**
 * Camino tallado en la montaña: la altura sigue una rampa uniforme (pendiente suave) desde
 * la carretera hasta la cima, con taludes hacia el terreno natural. La cima queda plana (mirador).
 */
function carveTrail(x: number, z: number, h: number) {
  if (x < TRAIL_BOX.x0 || x > TRAIL_BOX.x1 || z < TRAIL_BOX.z0 || z > TRAIL_BOX.z1) return h;
  const { d, s, length } = trailDistance(x, z);
  const half = TRAIL.width / 2;
  if (d < half + 7) {
    // Llega a la altura del mirador justo en el borde de la explanada.
    const k = Math.min(1, s / (length - LOOKOUT.radius));
    const target = LOOKOUT_HEIGHT * (k * k * (3 - 2 * k) * 0.35 + k * 0.65);
    const w = 1 - smoothstep(half, half + 7, d);
    h += (target - h) * w;
  }
  const ds = Math.hypot(x - LOOKOUT.position[0], z - LOOKOUT.position[1]);
  if (ds < LOOKOUT.radius + 7) h += (LOOKOUT_HEIGHT - h) * (1 - smoothstep(LOOKOUT.radius, LOOKOUT.radius + 7, ds));
  return h;
}

/** Profundidad del cauce y del agua bajo la orilla (m). */
const CREEK_DEPTH = 1.3;
const WATER_BELOW_BANK = 0.55;
const CREEK_BOX = (() => {
  const m = CREEK.bank + CREEK.pondRadius + 2;
  const xs = CREEK.points.map((p) => p[0]);
  const zs = CREEK.points.map((p) => p[1]);
  return { x0: Math.min(...xs) - m, x1: Math.max(...xs) + m, z0: Math.min(...zs) - m, z1: Math.max(...zs) + m };
})();

/** Cauce del arroyo: baja el terreno respecto a la orilla (altura en el eje), con taludes suaves. */
function carveCreek(x: number, z: number, h: number) {
  if (x < CREEK_BOX.x0 || x > CREEK_BOX.x1 || z < CREEK_BOX.z0 || z > CREEK_BOX.z1) return h;
  const { d, cx, cz } = creekDistance(x, z);
  if (d >= CREEK.bank) return h;
  const bank = reliefAt(cx, cz);
  const w = 1 - smoothstep(CREEK.bed, CREEK.bank, d);
  return h + (bank - CREEK_DEPTH - h) * w;
}

/** Altura del agua en (x, z) si el punto está sobre el arroyo o la laguna; null si no. */
export function waterAt(x: number, z: number): number | null {
  if (x > ARENA_X0) return arenaWater(x, z);
  if (Math.hypot(x - OASIS.position[0], z - OASIS.position[1]) < OASIS.radius) return OASIS.water;
  if (Math.hypot(x - SIERRA.center[0], z - SIERRA.center[1]) < SIERRA.radius + 26) {
    const rv = riverNearest(x, z);
    return rv.d < rv.bed + 1.6 ? rv.water : null;
  }
  if (x < CREEK_BOX.x0 || x > CREEK_BOX.x1 || z < CREEK_BOX.z0 || z > CREEK_BOX.z1) return null;
  const { d, cx, cz } = creekDistance(x, z);
  if (d > CREEK.bed + 1.6) return null;
  return reliefAt(cx, cz) - WATER_BELOW_BANK;
}

/**
 * Sierra: carretera (con puerto), explanada, camino de tierra a la cumbre y el cañón del río.
 * El río se talla al final: corta la carretera y el camino, y los puentes salvan el hueco.
 */
function carveSierra(x: number, z: number, h: number) {
  if (Math.hypot(x - SIERRA.center[0], z - SIERRA.center[1]) > SIERRA.radius + 26) return h;
  const road = polyNearest(SIERRA_ROAD.points, x, z);
  const rh = SIERRA_ROAD.width / 2;
  if (road.d < rh + 9) h += (road.v[0]! - h) * (1 - smoothstep(rh + 0.5, rh + 9, road.d));
  const dp = Math.hypot(x - SIERRA_PLAZA.position[0], z - SIERRA_PLAZA.position[1]);
  if (dp < SIERRA_PLAZA.radius + 7) h += (6.5 - h) * (1 - smoothstep(SIERRA_PLAZA.radius, SIERRA_PLAZA.radius + 7, dp));
  const trail = polyNearest(SIERRA_TRAIL.points, x, z);
  const th = SIERRA_TRAIL.width / 2;
  if (trail.d < th + 7) h += (trail.v[0]! - h) * (1 - smoothstep(th + 0.3, th + 7, trail.d));
  const ds = Math.hypot(x - SUMMIT.position[0], z - SUMMIT.position[1]);
  if (ds < SUMMIT.radius + 7) h += (SUMMIT.height - h) * (1 - smoothstep(SUMMIT.radius, SUMMIT.radius + 7, ds));
  const rv = riverNearest(x, z);
  if (rv.d < rv.bed + rv.bank) {
    const inner = rv.d < rv.bed ? rv.water - 1.0 + (rv.d / rv.bed) * 0.5 : rv.water + 0.5;
    const w = 1 - smoothstep(rv.bed, rv.bed + rv.bank, rv.d);
    h = Math.min(h, h + (inner - h) * w);
  }
  return h;
}

/**
 * Desierto: la pista de tierra (talla el cañón de la cordillera) y la laguna del oasis.
 */
function carveDesert(x: number, z: number, h: number) {
  if (Math.hypot(x - DESERT.center[0], z - DESERT.center[1]) > DESERT.radius + 70) return h;
  const road = polyNearest(DESERT_ROAD.points, x, z);
  const rh = DESERT_ROAD.width / 2;
  if (road.d < rh + 10) h += (road.v[0]! - h) * (1 - smoothstep(rh + 0.5, rh + 10, road.d));
  const dp = Math.hypot(x - OASIS.position[0], z - OASIS.position[1]);
  if (dp < OASIS.plaza + 6) h += (DESERT.floor - h) * (1 - smoothstep(OASIS.plaza, OASIS.plaza + 6, dp));
  // Laguna: cuenco suave, ≈1 m de agua en el centro.
  if (dp < OASIS.radius + 2) {
    const k = Math.max(0, 1 - (dp / (OASIS.radius + 2)) ** 2);
    h = Math.min(h, DESERT.floor - k * 1.6);
  }
  return h;
}

/** Hundimiento de los lodazales (m). */
const MUD_DEPTH = 0.4;

/** Altura final del terreno en (x, z). */
export function heightAt(x: number, z: number) {
  // Mundo de carreras (lejos de la isla): su propia rejilla de alturas.
  if (x > ARENA_X0) return arenaHeight(x, z);
  const r = Math.hypot(x, z);
  const er = r < 100 ? r : effectiveRadius(x, z);
  let relief = carveCreek(x, z, carveTrail(x, z, reliefAt(x, z)));
  if (r > 100) relief = carveDesert(x, z, carveSierra(x, z, relief));
  relief -= mudAt(x, z) * MUD_DEPTH;
  if (er < BEACH_START) return relief;
  const wobble = Math.sin(x * 0.07) * Math.cos(z * 0.06) * 0.6;
  return Math.max(-(er - BEACH_START) * 0.22 + wobble * Math.min(1, (er - BEACH_START) / 10), -7) + relief;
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
