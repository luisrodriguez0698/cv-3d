/**
 * Mundo de carreras: un mapa aparte, lejos de la isla (centrado en ARENA.center), con tres zonas
 * y un circuito largo en cada una:
 *  - Bosque (oeste): tierra, pinos y un vado de agua.
 *  - Cañón Rojo (este): arena, mesetas y saltos.
 *  - Montaña (norte): asfalto entre rocas y nieve.
 *  - Glaciar: hielo y nieve, con tramos que resbalan.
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

export type Biome = "bosque" | "canon" | "montana" | "glaciar";
export type ArenaTrackId = "bosque" | "canon" | "montana" | "glaciar";

/** Túnel: "hill" = atraviesa un cerro; "under" = el camino baja y pasa bajo tierra. */
export type TunnelKind = "hill" | "under";
export interface ArenaTunnel {
  /** Primer y último punto del trazado techado (≈5 m cada uno), en el sentido de la carrera. */
  from: number;
  to: number;
  kind: TunnelKind;
}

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
  /** Índice en `path` de cada checkpoint (para orientar el arco con la pista y saber su altura). */
  cpIdx: number[];
  /** Saltos (índices del trazado donde está el borde de la rampa). */
  jumps: number[];
  /** Centro (índice del trazado) de cada vado o lago: las mega rampas los evitan. */
  waterIdx: number[];
  /**
   * Cruce en puente (circuitos en 8): `over` = índice del trazado sobre el puente, `under` = el que
   * pasa por debajo; `deck` = medio largo del tablero en puntos del trazado (≈5 m).
   */
  bridge: { over: number; under: number; deck: number } | null;
  /**
   * Agua que cruza el camino. Los lagos de lodo son charcas redondas; los ríos son un arroyo de
   * montaña (`stream`: cauce serpenteante en coordenadas del mundo) que atraviesa la pista.
   */
  fords: { position: [number, number]; radius: number; level: number; mud?: boolean; stream?: [number, number, number][] }[];
  /** Túneles oscuros (índices del trazado). */
  tunnels: ArenaTunnel[];
  /** Tramos de hielo (índices del trazado, de `from` a `to`). */
  ice: { from: number; to: number }[];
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

/**
 * Cada pista es su propio mundo: con una pista activa, TODO el mapa usa su zona (relieve, colores,
 * vegetación) y solo se talla su camino. Así desde el bosque ya no se ven las dunas del cañón ni el
 * asfalto de la montaña.
 */
let forced: Biome | null = null;
const PURE: Record<Biome, { montana: number; canon: number; bosque: number; glaciar: number }> = {
  bosque: { montana: 0, canon: 0, bosque: 1, glaciar: 0 },
  canon: { montana: 0, canon: 1, bosque: 0, glaciar: 0 },
  montana: { montana: 1, canon: 0, bosque: 0, glaciar: 0 },
  glaciar: { montana: 0, canon: 0, bosque: 0, glaciar: 1 },
};

/** Peso de cada zona en (lx, lz) locales (suman ≈1). */
export function biomeWeights(lx: number, lz: number) {
  if (forced) return PURE[forced];
  const mont = 1 - smooth(-200, -120, lz);
  const east = smooth(-60, 60, lx);
  return { montana: mont, canon: (1 - mont) * east, bosque: (1 - mont) * (1 - east), glaciar: 0 };
}

/** Relieve natural (sin pistas), coordenadas locales. */
function baseHeight(lx: number, lz: number) {
  const w = biomeWeights(lx, lz);
  // Solo se calcula el ruido de las zonas que pesan aquí (casi siempre una): mismo resultado, ~3× menos trabajo.
  // Bosque: lomas suaves.
  const forest = w.bosque > 0 ? fbm(lx / 180, lz / 180) * 16 + fbm(lx / 60, lz / 60, 2) * 3 : 0;
  // Cañón: dunas en crestas + mesetas planas de cima.
  let canyon = 0;
  if (w.canon > 0) {
    const dunes = Math.abs(Math.sin(lx / 38 + Math.sin(lz / 70) * 1.4)) * 4 + fbm(lx / 150, lz / 150) * 8;
    const mesa = smooth(0.25, 0.32, fbm(lx / 120 + 9, lz / 120 - 4, 3)) * 18;
    canyon = dunes + mesa;
  }
  // Montaña: relieve fuerte con crestas.
  const ridge = w.montana > 0 ? (1 - Math.abs(fbm(lx / 220 + 3, lz / 220 + 1))) * 34 + fbm(lx / 70, lz / 70, 3) * 6 - 6 : 0;
  // Glaciar: campos de nieve ondulados con lomos de hielo.
  const glacier = w.glaciar > 0 ? fbm(lx / 230 + 5, lz / 230 - 2) * 18 + (1 - Math.abs(fbm(lx / 90 - 3, lz / 90 + 7, 3))) * 8 - 3 : 0;
  let h = forest * w.bosque + canyon * w.canon + ridge * w.montana + glacier * w.glaciar;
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

/**
 * Circuito en 8 (dos lazos que se cruzan en el centro; uno pasa por un puente). Plantilla en metros,
 * empieza abajo del lazo derecho; `sx`/`sz` escalan, `rot` gira (rad) y `left` encoge el lazo izquierdo.
 */
function fig8(cx: number, cz: number, sx: number, sz: number, rot = 0, left = 1): [number, number][] {
  const T: [number, number][] = [
    [200, -150], [100, -110], [0, 0], [-100, 110], [-200, 150], [-300, 110], [-340, 10], [-320, -90],
    [-230, -150], [-110, -110], [0, 0], [110, 110], [230, 150], [320, 90], [340, -10], [300, -110],
  ];
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return T.map(([x, z]) => {
    const k = x < 0 ? left : 1;
    const X = x * sx * k;
    const Z = z * sz * k;
    return [cx + X * c - Z * s, cz + X * s + Z * c];
  });
}

/** Serpentina de montaña: recta larga abajo y regreso en zigzag con horquillas cerradas. */
function switchbacks(cx: number, cz: number, sc: number): [number, number][] {
  const T: [number, number][] = [
    [-300, -150], [0, -165], [300, -150], [345, -40], [320, 110], [240, 160], [165, 105], [150, -10],
    [100, -60], [40, -15], [25, 100], [-40, 160], [-115, 110], [-130, -5], [-180, -60], [-240, -20],
    [-260, 100], [-320, 150], [-370, 60], [-350, -90],
  ];
  return T.map(([x, z]) => [cx + x * sc, cz + z * sc]);
}

/** Glaciar: lazo largo con una bolsa de curvas y una horquilla al final. */
const GLACIER: [number, number][] = [
  [-300, -105], [-112, -161], [75, -120], [225, -176], [341, -82], [323, 56], [218, 105], [131, 45],
  [38, 90], [64, 199], [-52, 259], [-210, 225], [-247, 128], [-161, 79], [-240, -15],
];

interface TrackDef {
  id: ArenaTrackId;
  biome: Biome;
  name: string;
  emoji: string;
  desc: string;
  ctrl: [number, number][];
  /** Fracciones de la vuelta con salto. */
  jumps: number[];
  /** Dónde arranca la vuelta (fracción del trazado de la plantilla): la salida, en una recta. */
  startAt: number;
  /** Fracciones de la vuelta con vado de agua (río que cruza el camino). */
  fords: number[];
  /** Lagos de lodo: vado más largo con el fondo de barro (frena mucho). */
  lakes: number[];
  /** Lomas en el camino: [fracción del centro, alto (m), largo (m)]. Rápido, en la cima se vuela. */
  hills: [number, number, number][];
}

const DEFS: TrackDef[] = [
  { id: "bosque", biome: "bosque", name: "Bosque de pinos", emoji: "🌲", desc: "Circuito en 8 con puente, entre pinos, río y lago de lodo", ctrl: fig8(-330, 180, 0.8, 0.95), startAt: 0.065, jumps: [0.262, 0.906], fords: [0.468], lakes: [0.848], hills: [[0.668, 8, 110]] },
  { id: "canon", biome: "canon", name: "Cañón Rojo", emoji: "🏜️", desc: "Ocho con puente entre mesetas, río y saltos largos", ctrl: fig8(330, 180, 0.78, 0.85, Math.PI / 2, 0.82), startAt: 0.07, jumps: [0.194, 0.405], fords: [0.635], lakes: [], hills: [[0.277, 8, 110], [0.928, 9, 100]] },
  { id: "glaciar", biome: "glaciar", name: "Glaciar", emoji: "🧊", desc: "Hielo que resbala, túneles helados y arroyo de deshielo", ctrl: GLACIER, startAt: 0.02, jumps: [0.31, 0.735], fords: [0.7], lakes: [], hills: [[0.12, 8, 110], [0.86, 9, 100]] },
  { id: "montana", biome: "montana", name: "Paso de montaña", emoji: "🏔️", desc: "Serpentina de horquillas, cuestas, dos arroyos y nieve", ctrl: switchbacks(0, -365, 0.8), startAt: 0.02, jumps: [0.16, 0.657], fords: [0.263, 0.705], lakes: [0.768], hills: [[0.34, 10, 120], [0.909, 9, 110]] },
];

const JUMP_LEN = 20;
const JUMP_H = 3.2;
const FORD_LEN = 26;
/** Puente del cruce: altura libre sobre el camino de abajo (m), medio tablero y medio largo con rampas (puntos ≈5 m). */
export const BRIDGE = { clear: 7.5, deck: 6, ramp: 22 };
const LAKE_LEN = 80;
/** Arroyos: media anchura del agua, del cauce tallado y hasta dónde bajan las orillas (m). */
export const STREAM = { water: 5.6, bed: 7.5, bank: 15 };

/** Punto más cercano de un cauce [x, z, nivel del agua]: distancia y nivel del agua ahí. */
const _near = { d: 0, level: 0 };
function streamNear(x: number, z: number, pts: [number, number, number][]) {
  _near.d = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az, al] = pts[i - 1]!;
    const dx = pts[i]![0] - ax;
    const dz = pts[i]![1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < _near.d) {
      _near.d = d;
      _near.level = al + (pts[i]![2] - al) * t;
    }
  }
  return _near;
}
/**
 * Túneles: media anchura interior (paredes), alto libre, cuánto baja el camino en los subterráneos y
 * alto del cerro sobre el camino en los que lo atraviesan; `ramp` = puntos (≈5 m) de bajada/subida;
 * `wall` = grosor de las paredes (gruesas: la tierra de alrededor sube escondida dentro de ellas).
 */
export const TUNNEL = { half: ARENA.road + 1.6, height: 7.5, dip: 9, hill: 14, ramp: 12, wall: 7 };
/** Cara interior de las paredes del túnel (desde el centro del camino). */
export const TUNNEL_INNER = TUNNEL.half - 0.6;
/** Cuánto queda la "tierra" encima del techo, sobre el camino (m). */
export const tunnelCover = (k: TunnelKind) => (k === "under" ? TUNNEL.dip : TUNNEL.hill);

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
  const raw = closedSpline(def.ctrl, 5);
  const n = raw.length;
  // La vuelta empieza donde diga `startAt` (en una recta, lejos del cruce).
  const s0shift = Math.round(def.startAt * n);
  const local = raw.map((_, i) => raw[(i + s0shift) % n]!);
  // Altura del camino: el terreno suavizado (sin baches) y sin pendientes imposibles.
  const prev = forced;
  forced = def.biome; // la altura del camino sale del relieve de SU mundo
  let h = local.map(([x, z]) => baseHeight(x, z));
  forced = prev;
  h = smoothCircular(smoothCircular(h, 14), 10);
  // Lomas: subida y bajada suaves (coseno). A toda velocidad, en la cima el coche se despega.
  for (const [f, hh, len] of def.hills) {
    const c = Math.round(f * n);
    const half = Math.round(len / 2 / 5);
    for (let k = -half; k <= half; k++) h[(((c + k) % n) + n) % n]! += hh * 0.5 * (1 + Math.cos((k / half) * Math.PI));
  }
  // Túneles subterráneos: el camino baja `dip` m (rampas en coseno) y vuelve a subir al salir.
  const L0 = HAZARD_LAYOUT[def.id];
  const tunnels: ArenaTunnel[] = L0.tunnels.map(([a, b, kind]) => ({ from: Math.round(a * n), to: Math.round(b * n), kind }));
  for (const t of tunnels) {
    if (t.kind !== "under") continue;
    for (let i = t.from - TUNNEL.ramp; i <= t.to + TUNNEL.ramp; i++) {
      const out = i < t.from ? t.from - i : i > t.to ? i - t.to : 0;
      const w = out === 0 ? 1 : 0.5 * (1 + Math.cos((Math.PI * out) / TUNNEL.ramp));
      h[((i % n) + n) % n]! -= TUNNEL.dip * w;
    }
  }
  const ice = L0.ice.map(([a, b]) => ({ from: Math.round(a * n), to: Math.round(b * n) }));
  // Cruce (circuito en 8): el segundo paso va por un puente; sube y baja con rampas suaves.
  let bridge: ArenaTrack["bridge"] = null;
  {
    let best = Infinity;
    let bi = -1;
    let bj = -1;
    for (let i = 0; i < n; i++)
      for (let j = i + 40; j < n; j++) {
        if (n - (j - i) < 40) continue;
        const d = Math.hypot(local[i]![0] - local[j]![0], local[i]![1] - local[j]![1]);
        if (d < best) {
          best = d;
          bi = i;
          bj = j;
        }
      }
    if (best < 6) {
      const lift = h[bi]! + BRIDGE.clear - h[bj]!;
      for (let k = -BRIDGE.ramp; k <= BRIDGE.ramp; k++) {
        const a = Math.abs(k);
        const w = a <= BRIDGE.deck ? 1 : 0.5 * (1 + Math.cos((Math.PI * (a - BRIDGE.deck)) / (BRIDGE.ramp - BRIDGE.deck)));
        h[(((bj + k) % n) + n) % n]! += lift * w;
      }
      bridge = { over: bj, under: bi, deck: BRIDGE.deck };
    }
  }
  // Saltos: rampa que sube y corta de golpe (se vuela), con aterrizaje plano.
  const jumps = def.jumps.map((f) => Math.round(f * n) % n);
  const pathH = h.slice();
  const steps = Math.round(JUMP_LEN / 5);
  for (const j of jumps) for (let k = 0; k <= steps; k++) pathH[(j - steps + k + n) % n]! += (k / steps) * JUMP_H;
  // Vados: el camino baja y queda bajo el agua unos centímetros.
  const fords: ArenaTrack["fords"] = [];
  const waterIdx = [...def.fords, ...def.lakes].map((f) => Math.round(f * n) % n);
  for (const [f, lake] of [...def.fords.map((f) => [f, false] as const), ...def.lakes.map((f) => [f, true] as const)]) {
    const c = Math.round(f * n) % n;
    const level = h[c]! - (lake ? 0.5 : 0.6);
    const half = Math.round((lake ? LAKE_LEN : FORD_LEN) / 2 / 5);
    // (Los arroyos son angostos: el camino solo baja lo justo para cruzarlos.)
    for (let k = -half - 6; k <= half + 6; k++) {
      const i = (c + k + n) % n;
      const w = 1 - smooth(half, half + 6, Math.abs(k));
      pathH[i] = lerp(pathH[i]!, level - 0.45, w);
    }
    const [x, z] = local[c]!;
    if (lake) {
      fords.push({ position: [x + ARENA.center[0], z + ARENA.center[1]], radius: 44, level, mud: true });
      continue;
    }
    // Río: arroyo de montaña que cruza de lado a lado, serpenteando. Cada orilla sigue hasta ~85 m
    // o hasta que el terreno queda más bajo que el agua (ahí el río "se pierde").
    const a = local[(c - 2 + n) % n]!;
    const b = local[(c + 2) % n]!;
    const tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const tx = (b[0] - a[0]) / tl;
    const tz = (b[1] - a[1]) / tl;
    // Hacia donde el terreno sube, el cauce se talla a nivel; hacia donde baja, el agua desciende con
    // él (rápidos), siempre un poco por debajo del suelo.
    const sides: [number, number, number][][] = [];
    forced = def.biome;
    for (const sd of [-1, 1]) {
      const pts: [number, number, number][] = [];
      let lv = level;
      for (let dist = 0; dist <= 85; dist += 5) {
        const wig = Math.sin(dist / 13 + c) * 6 * Math.min(1, dist / 30);
        const px = x + tz * sd * dist + tx * wig;
        const pz = z - tx * sd * dist + tz * wig;
        // Sin cruzar otra parte de la pista (en los circuitos en 8 vuelve a pasar cerca).
        if (dist > 12) {
          let clash = false;
          for (let k = 0; k < n && !clash; k += 2) {
            const di = Math.min((((k - c) % n) + n) % n, (((c - k) % n) + n) % n);
            if (di > 10 && Math.hypot(local[k]![0] - px, local[k]![1] - pz) < ARENA.road + STREAM.bank + 4) clash = true;
          }
          if (clash) break;
        }
        if (dist > 9) lv = Math.min(lv, baseHeight(px, pz) - 0.7);
        pts.push([px, pz, lv]);
      }
      sides.push(pts);
    }
    forced = prev;
    const stream = [...sides[0]!.reverse(), ...sides[1]!.slice(1)].map(([px, pz, lv]) => [px + ARENA.center[0], pz + ARENA.center[1], lv] as [number, number, number]);
    fords.push({ position: [x + ARENA.center[0], z + ARENA.center[1]], radius: 90, level, stream });
  }
  const path = local.map(([x, z]) => [x + ARENA.center[0], z + ARENA.center[1]] as [number, number]);
  let length = 0;
  for (let i = 0; i < n; i++) length += Math.hypot(path[(i + 1) % n]![0] - path[i]![0], path[(i + 1) % n]![1] - path[i]![1]);
  // Salida en el tramo más recto cerca del índice 0 (aquí basta el 0) y 9 checkpoints repartidos.
  const s0 = 0;
  const yaw = Math.atan2(path[(s0 + 2) % n]![0] - path[s0]![0], path[(s0 + 2) % n]![1] - path[s0]![1]);
  const CPS = 9;
  const checkpoints: [number, number][] = [];
  const cpIdx: number[] = [];
  {
    // Que ningún checkpoint caiga encima de un salto, de un vado, del puente (se reaparecería abajo)
    // ni de una mega rampa (se reaparecería en el foso). Se reparten entre los puntos libres, en orden.
    const near = (i: number, c: number, r: number) => Math.min((((i - c) % n) + n) % n, (((c - i) % n) + n) % n) <= r;
    const onBridge = (i: number) => !!bridge && (near(i, bridge.over, BRIDGE.ramp + 2) || near(i, bridge.under, 10));
    const avoid = bridge ? [...waterIdx, bridge.over, bridge.under] : waterIdx;
    const megas = HAZARD_LAYOUT[def.id].mega.map((f) => megaStart(local, pathH, jumps, avoid, f, tunnels));
    const busy = (i: number) =>
      onBridge(i) ||
      waterIdx.some((w) => near(i, w, 7)) ||
      // Ni bajo los martillos ni encima de rocas, charcos o lomitas (se reaparece ahí).
      L0.pendulums.some(([f, count]) => {
        const p0 = Math.round(f * n);
        return (((i - p0) % n) + n) % n <= count * 2 + 3 || near(i, p0, 3);
      }) ||
      [...L0.rocks, ...L0.mud].some((f) => near(i, Math.round(f * n), 4)) ||
      L0.whoops.some((f) => (((i - Math.round(f * n)) % n) + n) % n <= 7) ||
      tunnels.some((t) => i >= t.from - (t.kind === "under" ? 4 : 3) && i <= t.to + 3) ||
      jumps.some((j) => (i - j + n) % n < steps + 3 || (j - i + n) % n < 4) ||
      megas.some((m) => (i - m + n) % n < MEGA_SPAN_IDX || (m - i + n) % n < 8) ||
      i < 8 ||
      i > n - 4;
    let prev = 0;
    for (let k = 1; k <= CPS; k++) {
      const want = Math.round((k / (CPS + 1)) * n);
      let best = -1;
      for (let d = 0; d < n && best < 0; d++)
        for (const c of [want + d, want - d]) {
          if (c > prev + 6 && c < n - 4 && !busy(c)) {
            best = c;
            break;
          }
        }
      if (best < 0) continue;
      prev = best;
      checkpoints.push(path[best]!);
      cpIdx.push(best);
    }
  }
  checkpoints.push(path[s0]!);
  cpIdx.push(s0);
  return { id: def.id, biome: def.biome, name: def.name, emoji: def.emoji, desc: def.desc, path, pathH, length, start: { position: path[s0]!, yaw }, checkpoints, cpIdx, jumps, waterIdx, bridge, fords, tunnels, ice };
}

/** Pose de un checkpoint: en el camino, mirando en el sentido de la pista (para el arco y reaparecer). */
export function checkpointPose(tr: ArenaTrack, k: number) {
  const n = tr.path.length;
  const i = tr.cpIdx[k] ?? 0;
  const a = tr.path[(i - 2 + n) % n]!;
  const b = tr.path[(i + 2) % n]!;
  return { x: tr.path[i]![0], z: tr.path[i]![1], y: tr.pathH[i]!, yaw: Math.atan2(b[0] - a[0], b[1] - a[1]) };
}

// ── Rejilla de alturas (perezosa, por bloques: solo se calcula la zona que se usa) ──
//
// Cada punto de la rejilla depende solo de su posición (relieve + distancia a los caminos cercanos
// + vados), así que se calcula por bloques de 32×32 celdas cuando algo los pide: al cargar una pista
// solo se construye su zona y no el mapa entero (antes ~0.5 s de congelón en PC y más en celular).

let tracks: Record<ArenaTrackId, ArenaTrack> | null = null;

export function arenaTracks(): Record<ArenaTrackId, ArenaTrack> {
  if (!tracks) tracks = Object.fromEntries(DEFS.map((d) => [d.id, buildTrack(d)])) as Record<ArenaTrackId, ArenaTrack>;
  return tracks;
}

const G = ARENA_GRID;
const idx = (col: number, row: number) => row * G + col;
const FLAT = ARENA.road + 1.5;
/**
 * Hueco tallado para un túnel (desde el centro): plano hasta la mitad del grosor de las paredes y de
 * ahí sube la tierra, todo dentro de la pared. Las celdas del terreno miden 2.5 m y sus triángulos
 * interpolan en diagonal: con un hueco justo del ancho interior, la ladera se metía al túnel.
 */
const TUNNEL_CUT = TUNNEL_INNER + TUNNEL.wall / 2;
const TUNNEL_RISE = TUNNEL.wall / 2 - 0.5;
/** Alcance de los tramos de túnel: el cerro de encima se funde con el relieve hasta ~40 m. */
const TUNNEL_REACH = TUNNEL_CUT + TUNNEL_RISE + 36;
const BERM = 11;
/** Alcance de un tramo de camino sobre el terreno (tallado y bermas caben de sobra). */
const REACH = ARENA.road + 18;

// Tramos de camino agrupados en cubetas de BUCKET m (coordenadas locales), para consultar solo los cercanos.
const BUCKET = 40;
const NBK = Math.ceil(ARENA.size / BUCKET) + 1;
/** Por tramo: ax, az, bx, bz, ha, hb, tipo (0 camino, 1 tablero del puente, 2 túnel), tierra encima del túnel. */
const STRIDE = 8;
let segs: Float64Array | null = null;
let buckets: Uint32Array[] | null = null;
let fordList: { x: number; z: number; r: number; level: number; stream?: [number, number, number][] }[] = [];

const bucketOf = (l: number) => Math.min(NBK - 1, Math.max(0, Math.floor((l + ARENA_HALF) / BUCKET)));

/** Pista cuyo mundo está montado (null = ninguna todavía). */
let active: ArenaTrackId | null = null;

/** Monta el mundo de una pista (relieve de su zona y solo su camino). Barato; idempotente. */
export function setArenaTrack(id: ArenaTrackId) {
  if (active === id) return;
  active = id;
  forced = arenaTracks()[id].biome;
  segs = null;
  buckets = null;
  ensureSegments();
  if (done) done.fill(0); // la rejilla fina se vuelve a calcular (por bloques) para este mundo
}
export const activeArenaTrack = () => active;

/** Distancia (m, en 2D) al camino de la pista montada, a cualquier distancia (para "fuera de pista"). */
export function arenaTrackDistance(x: number, z: number): number {
  if (!active) return 0;
  const path = arenaTracks()[active].path;
  let best = Infinity;
  for (const [px, pz] of path) {
    const d = (px - x) ** 2 + (pz - z) ** 2;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/**
 * ¿El punto quedó del otro lado de un barandal? (un martillazo lo lanzó por encima): está junto a un
 * tramo con barandal y más lejos del centro que el barandal.
 */
const railMask = new Map<ArenaTrackId, Uint8Array>();
export function arenaOutsideRails(x: number, z: number): boolean {
  if (!active) return false;
  const tr = arenaTracks()[active];
  let mask = railMask.get(active);
  if (!mask) {
    mask = new Uint8Array(tr.path.length);
    for (const zn of arenaHazards(active).rails) for (let i = zn.from; i <= zn.to; i++) mask[i % tr.path.length] = 1;
    railMask.set(active, mask);
  }
  let best = Infinity;
  let bi = 0;
  for (let i = 0; i < tr.path.length; i++) {
    const d = (tr.path[i]![0] - x) ** 2 + (tr.path[i]![1] - z) ** 2;
    if (d < best) {
      best = d;
      bi = i;
    }
  }
  return mask[bi] === 1 && Math.sqrt(best) > ARENA.road + 2.6 && Math.sqrt(best) < 60;
}

function ensureSegments() {
  if (segs) return;
  const all = arenaTracks();
  const t = active ? { [active]: all[active] } : all;
  const cx = ARENA.center[0];
  const cz = ARENA.center[1];
  const data: number[] = [];
  const lists: number[][] = Array.from({ length: NBK * NBK }, () => []);
  for (const tr of Object.values(t)) {
    const n = tr.path.length;
    for (let i = 0; i < n; i++) {
      const ax = tr.path[i]![0] - cx;
      const az = tr.path[i]![1] - cz;
      const bx = tr.path[(i + 1) % n]![0] - cx;
      const bz = tr.path[(i + 1) % n]![1] - cz;
      const k = data.length / STRIDE;
      // Tablero del puente: cuenta como camino (distancia) pero no talla el terreno de abajo.
      const b = tr.bridge;
      const onDeck = b ? Math.min((((i - b.over) % n) + n) % n, (((b.over - i) % n) + n) % n) <= b.deck : false;
      const tun = tr.tunnels.find((t) => i >= t.from && i < t.to);
      data.push(ax, az, bx, bz, tr.pathH[i]!, tr.pathH[(i + 1) % n]!, onDeck ? 1 : tun ? 2 : 0, tun ? tunnelCover(tun.kind) : 0);
      const R = tun ? TUNNEL_REACH : REACH;
      for (let q = bucketOf(Math.min(az, bz) - R); q <= bucketOf(Math.max(az, bz) + R); q++)
        for (let p = bucketOf(Math.min(ax, bx) - R); p <= bucketOf(Math.max(ax, bx) + R); p++) lists[q * NBK + p]!.push(k);
    }
  }
  segs = Float64Array.from(data);
  buckets = lists.map((l) => Uint32Array.from(l));
  fordList = Object.values(t).flatMap((tr) =>
    tr.fords.map((f) => ({ x: f.position[0] - cx, z: f.position[1] - cz, r: f.radius, level: f.level, stream: f.stream?.map(([x, z, l]) => [x - cx, z - cz, l] as [number, number, number]) })),
  );
}

/** Altura y distancia al camino en un punto (coordenadas locales), exactas (sin interpolar). */
const _pt = { h: 0, d: 0 };
function evalPoint(lx: number, lz: number) {
  let h = baseHeight(lx, lz);
  // Distancia al camino más cercano (solo tramos de la cubeta).
  let d = 1e9;
  let dDeck = 1e9;
  let rhDeck = 0;
  let rh = 0;
  let cover = 0;
  const list = buckets![bucketOf(lz) * NBK + bucketOf(lx)]!;
  const sg = segs!;
  for (let i = 0; i < list.length; i++) {
    const o = list[i]! * STRIDE;
    const ax = sg[o]!, az = sg[o + 1]!;
    const dx = sg[o + 2]! - ax;
    const dz = sg[o + 3]! - az;
    const len2 = dx * dx + dz * dz || 1;
    const s = Math.max(0, Math.min(1, ((lx - ax) * dx + (lz - az) * dz) / len2));
    const dd = Math.hypot(lx - (ax + dx * s), lz - (az + dz * s));
    if (sg[o + 6] === 1) {
      if (dd < dDeck) {
        dDeck = dd;
        rhDeck = sg[o + 4]! + (sg[o + 5]! - sg[o + 4]!) * s;
      }
      continue;
    }
    if (dd < d) {
      d = dd;
      rh = sg[o + 4]! + (sg[o + 5]! - sg[o + 4]!) * s;
      cover = sg[o + 6] === 2 ? sg[o + 7]! : 0;
    }
  }
  let dOut = d;
  // Túnel: hueco justo del ancho de las paredes y, alrededor, la tierra a ras del techo (un cerro
  // o el suelo de arriba en los subterráneos) que se funde con el relieve más lejos.
  if (cover > 0) {
    if (d <= TUNNEL_CUT) h = rh;
    else {
      const e = TUNNEL_CUT + TUNNEL_RISE;
      h = lerp(rh + cover * smooth(TUNNEL_CUT, e, d), h, smooth(e + 1, e + 36, d));
    }
    // Dentro: arcén normal; fuera: sin tierra pisada ni árboles pegados al techo.
    dOut = d <= TUNNEL_CUT ? d : d + 8;
  }
  // Tallado: camino plano, arcén, berma y transición al terreno.
  else if (d <= FLAT) h = rh;
  else if (d <= FLAT + BERM + 4) {
    const x = (d - FLAT) / BERM;
    const bump = x < 0.7 ? Math.sin((x / 0.7) * Math.PI) * 1.5 : 0;
    h = lerp(rh, h, smooth(0, 1, x)) + bump;
  }
  // Charcas de los vados (el camino se queda como está; alrededor se hace un cuenco con agua).
  for (const f of fordList) {
    const fd = Math.hypot(lx - f.x, lz - f.z);
    if (fd > f.r || d <= FLAT) continue;
    if (f.stream) {
      // Arroyo: cauce hondo en el centro y orillas que bajan hasta el agua.
      const { d: sd, level: lv } = streamNear(lx, lz, f.stream);
      if (sd <= STREAM.bed) h = Math.min(h, lv - 1.3 * (1 - (sd / STREAM.bed) ** 2));
      else if (sd <= STREAM.bank) h = Math.min(h, lerp(lv, h, smooth(STREAM.bed, STREAM.bank, sd)) + (sd - STREAM.bed) * 0.08);
    } else h = Math.min(h, f.level - 1.4 * (1 - (fd / f.r) ** 2));
  }
  // Bajo el tablero del puente el terreno no puede asomar (las bermas de las rampas lo atravesaban).
  if (dDeck < d && dDeck <= ARENA.road + 2) h = Math.min(h, rhDeck - 1.4);
  _pt.h = h;
  _pt.d = Math.min(dOut, dDeck);
  return _pt;
}

const BLOCK = 32;
const NB = Math.ceil(G / BLOCK);
let grid: Float32Array | null = null;
/** Distancia al camino más cercano (para colores, árboles y bermas). */
let roadDist: Float32Array | null = null;
let done: Uint8Array | null = null;

function computeBlock(bx: number, bz: number) {
  const c1 = Math.min(G, (bx + 1) * BLOCK);
  const r1 = Math.min(G, (bz + 1) * BLOCK);
  for (let row = bz * BLOCK; row < r1; row++) {
    const lz = -ARENA_HALF + row * ARENA.cell;
    for (let col = bx * BLOCK; col < c1; col++) {
      const p = evalPoint(-ARENA_HALF + col * ARENA.cell, lz);
      const k = idx(col, row);
      grid![k] = p.h;
      roadDist![k] = p.d;
    }
  }
  done![bz * NB + bx] = 1;
}

/** Prepara trazados e índices (barato). La rejilla se llena sola, por bloques, cuando se consulta. */
export function ensureArena() {
  if (grid) return;
  ensureSegments();
  grid = new Float32Array(G * G);
  roadDist = new Float32Array(G * G);
  done = new Uint8Array(NB * NB);
}

/** Calcula los bloques que cubren las celdas [c0..c1]×[r0..r1]. */
function ensureCells(c0: number, c1: number, r0: number, r1: number) {
  ensureArena();
  const b0 = Math.max(0, Math.floor(c0 / BLOCK)), b1 = Math.min(NB - 1, Math.floor(c1 / BLOCK));
  const q0 = Math.max(0, Math.floor(r0 / BLOCK)), q1 = Math.min(NB - 1, Math.floor(r1 / BLOCK));
  for (let q = q0; q <= q1; q++) for (let b = b0; b <= b1; b++) if (!done![q * NB + b]) computeBlock(b, q);
}

/** ¿(x, z) del mundo cae dentro del mapa de carreras? */
export function inArena(x: number, z: number) {
  return Math.abs(x - ARENA.center[0]) <= ARENA_HALF + 200 && Math.abs(z - ARENA.center[1]) <= ARENA_HALF + 200;
}

function sample(which: "h" | "d", x: number, z: number) {
  const fx = Math.min(G - 1.001, Math.max(0, (x - ARENA.center[0] + ARENA_HALF) / ARENA.cell));
  const fz = Math.min(G - 1.001, Math.max(0, (z - ARENA.center[1] + ARENA_HALF) / ARENA.cell));
  const c = Math.floor(fx);
  const r = Math.floor(fz);
  ensureCells(c, c + 1, r, r + 1);
  const arr = which === "h" ? grid! : roadDist!;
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
  return sample("h", x, z);
}
export function arenaRoadDistance(x: number, z: number) {
  return sample("d", x, z);
}
/** Altura y distancia al camino exactas en un punto del mundo, sin tocar la rejilla (para mallas lejanas y árboles). */
export function arenaPoint(x: number, z: number) {
  ensureArena();
  const p = evalPoint(x - ARENA.center[0], z - ARENA.center[1]);
  return { h: p.h, d: p.d };
}

/** Rectángulo del mundo (x0..x1, z0..z1). */
export interface ArenaRect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/**
 * Heightfield de Rapier para una zona (ajustada a la rejilla): solo la de la pista activa, así se
 * calcula y se monta mucho menos. Devuelve también el rectángulo exacto que cubre y su centro.
 */
export function arenaHeightfield(r: ArenaRect) {
  const cx = ARENA.center[0];
  const cz = ARENA.center[1];
  const c0 = Math.max(0, Math.floor((r.x0 - cx + ARENA_HALF) / ARENA.cell));
  const c1 = Math.min(G - 1, Math.ceil((r.x1 - cx + ARENA_HALF) / ARENA.cell));
  const r0 = Math.max(0, Math.floor((r.z0 - cz + ARENA_HALF) / ARENA.cell));
  const r1 = Math.min(G - 1, Math.ceil((r.z1 - cz + ARENA_HALF) / ARENA.cell));
  ensureCells(c0, c1, r0, r1);
  const nCols = c1 - c0; // subdivisiones en X
  const nRows = r1 - r0; // subdivisiones en Z
  // Rapier: índice = fila + columna·(filas+1); filas → Z, columnas → X.
  const heights = new Float32Array((nRows + 1) * (nCols + 1));
  for (let col = 0; col <= nCols; col++) for (let row = 0; row <= nRows; row++) heights[row + col * (nRows + 1)] = grid![idx(c0 + col, r0 + row)]!;
  const rect: ArenaRect = { x0: cx - ARENA_HALF + c0 * ARENA.cell, x1: cx - ARENA_HALF + c1 * ARENA.cell, z0: cz - ARENA_HALF + r0 * ARENA.cell, z1: cz - ARENA_HALF + r1 * ARENA.cell };
  return { nRows, nCols, heights, rect };
}

export function arenaWater(x: number, z: number): number | null {
  for (const tr of active ? [arenaTracks()[active]] : Object.values(arenaTracks()))
    for (const f of tr.fords) {
      if (Math.hypot(x - f.position[0], z - f.position[1]) >= f.radius) continue;
      if (!f.stream) return f.level;
      const near = streamNear(x, z, f.stream);
      if (near.d < STREAM.water + 0.5) return near.level;
    }
  return null;
}

export const ARENA_TRACK_IDS: ArenaTrackId[] = ["bosque", "canon", "montana", "glaciar"];

/** Pista cuyo suelo ya tiene física montada (lo pone ArenaPhysics; lo espera la pantalla de carga). */
export const arenaStatus = { physicsFor: null as ArenaTrackId | null };

/** Zona de un punto del mundo (para colores y vegetación). */
export function biomeAt(x: number, z: number): Biome {
  const w = biomeWeights(x - ARENA.center[0], z - ARENA.center[1]);
  return w.glaciar > 0.5 ? "glaciar" : w.montana > 0.5 ? "montana" : w.canon > w.bosque ? "canon" : "bosque";
}

export { hash as arenaHash };

// ── Trampas y obstáculos de cada pista ──────────────────────────
//
// Péndulos que cruzan el camino (golpean), charcos que frenan (lodo / arena suelta / nieve según el
// mundo), turbos en el piso (lanzan) y rocas para esquivar. Posiciones fijas por pista (iguales para
// todos); los péndulos se mueven con el reloj de la carrera, así que todos los ven en el mismo sitio.

export interface HazardPose {
  x: number;
  z: number;
  /** Altura del camino ahí. */
  y: number;
  /** Rumbo del camino (0 = hacia +Z). */
  yaw: number;
}
export interface ArenaHazards {
  pendulums: (HazardPose & { phase: number })[];
  mud: (HazardPose & { r: number })[];
  boosts: HazardPose[];
  rocks: (HazardPose & { s: number })[];
  /** Mega rampas (tipo pista de juguete): rampa → foso → rampa de aterrizaje, en línea recta desde la pose. */
  megas: (HazardPose & { yEnd: number })[];
  /** Túneles: tramos (uno por punto del trazado) con paredes y techo; `cover` = tierra encima. */
  tunnels: { kind: TunnelKind; cover: number; segs: (HazardPose & { len: number })[] }[];
  /** Lomitas atravesadas en el camino (hacen saltar el coche). */
  whoops: HazardPose[];
  /** Zonas de reparación automática. */
  repairs: HazardPose[];
  /** Barriles bomba (estallan al golpearlos). */
  barrels: HazardPose[];
  /** Muros de cubos que se rompen al pasar, en la entrada de cada túnel. */
  breakWalls: HazardPose[];
  /**
   * Barandales a los dos lados del camino alrededor de cada obstáculo (índices del trazado, de
   * `from` a `to`): no se puede rodear la trampa por fuera de la pista.
   */
  rails: { from: number; to: number }[];
}

/** Fracciones de la vuelta (evitan la salida, los saltos, los vados y unas a otras). */
/**
 * Martillos: [posición, cuántos seguidos]. Los de una fila van cada 10 m y desfasados un cuarto de
 * vuelta: se abren uno tras otro, como una ola (pasarlos todos pide calcular la velocidad).
 */
interface Layout {
  pendulums: [number, number][];
  mud: number[];
  boosts: number[];
  rocks: number[];
  mega: number[];
  /** Túneles oscuros largos: [inicio, fin, tipo]. Los subterráneos además bajan ~60 m antes y suben ~60 m después. */
  tunnels: [number, number, TunnelKind][];
  whoops: number[];
  repairs: number[];
  /** Tramos de hielo: [inicio, fin]. */
  ice: [number, number][];
}
const HAZARD_LAYOUT: Record<ArenaTrackId, Layout> = {
  bosque: { pendulums: [[0.118, 3], [0.706, 4]], mud: [0.225, 0.93], boosts: [0.03, 0.652], rocks: [0.16, 0.948], mega: [0.75], tunnels: [[0.306, 0.43, "hill"]], whoops: [0.185], repairs: [0.638], ice: [[0.955, 0.997]] },
  canon: { pendulums: [[0.222, 4], [0.925, 3]], mud: [0.29, 0.37], boosts: [0.035, 0.43], rocks: [0.353, 0.955], mega: [0.8], tunnels: [[0.677, 0.77, "hill"]], whoops: [0.325], repairs: [0.14], ice: [] },
  montana: { pendulums: [[0.177, 3], [0.585, 4], [0.965, 3]], mud: [0.93], boosts: [0.025, 0.83], rocks: [0.355, 0.31], mega: [0.1], tunnels: [[0.43, 0.53, "under"]], whoops: [0.372], repairs: [0.565], ice: [[0.6, 0.64]] },
  glaciar: { pendulums: [[0.28, 3], [0.655, 3], [0.93, 4]], mud: [0.135, 0.775], boosts: [0.025, 0.57], rocks: [0.36, 0.615], mega: [0.8], tunnels: [[0.165, 0.26, "hill"], [0.44, 0.535, "under"]], whoops: [0.385], repairs: [0.59], ice: [[0.03, 0.12], [0.18, 0.245], [0.335, 0.43], [0.6, 0.665], [0.85, 0.97]] },
};
/** Mega rampa: subida (largo, alto), foso y bajada de aterrizaje (largo, alto), en m. */
export const MEGA = { rampLen: 13.5, rampH: 2.7, gap: 14, landLen: 15, landH: 2.4, width: 10, pitWidth: 30, boostBefore: 26 };
/** Puntos del trazado (≈5 m) que ocupa una mega rampa entera. */
const MEGA_SPAN_IDX = Math.ceil((MEGA.rampLen + MEGA.gap + MEGA.landLen) / 5) + 2;
/** Busca la mejor salida para una mega rampa cerca de la fracción `f`: el tramo más recto y plano. */
function megaStart(path: [number, number][], pathH: number[], jumps: number[], water: number[], f: number, tunnels: ArenaTunnel[] = []) {
  const n = path.length;
  const k = MEGA_SPAN_IDX;
  const c = Math.round(f * n);
  let best = c;
  let bestCost = Infinity;
  for (let i = c - 16; i <= c + 16; i++) {
    const a = path[((i % n) + n) % n]!;
    const b = path[(((i + k) % n) + n) % n]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    // Desvío máximo del camino respecto a la recta a→b (flecha de la curva).
    let dev = 0;
    for (let j = 1; j < k; j++) {
      const p = path[(((i + j) % n) + n) % n]!;
      dev = Math.max(dev, Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / len);
    }
    const climb = Math.abs(pathH[(((i + k) % n) + n) % n]! - pathH[((i % n) + n) % n]!);
    // Sin pisar los saltos de la pista (ni con el turbo de antes: ~6 puntos atrás).
    const clash = jumps.some((j) => {
      const d = (((j - i) % n) + n) % n;
      return d < k + 6 || d > n - 8;
    }) || water.some((w) => {
      // Ni cerca del agua (los vados y lagos ocupan ±8..10 puntos con su transición).
      const d = (((w - i) % n) + n) % n;
      return d < k + 18 || d > n - 18;
    }) || tunnels.some((t) => {
      // Ni pegada a un túnel (con su turbo antes y el aterrizaje después; los subterráneos, con sus rampas).
      const pad = t.kind === "under" ? TUNNEL.ramp + 4 : 1;
      return i + k + 4 > t.from - pad && i - 8 < t.to + pad;
    });
    const cost = dev + climb * 2 + Math.abs(i - c) * 0.05 + (clash ? 1000 : 0);
    if (cost < bestCost) {
      bestCost = cost;
      best = i;
    }
  }
  return ((best % n) + n) % n;
}
/** Lomitas: cuántas, separación (m), radio y cuánto asoman. */
export const WHOOPS = { count: 6, spacing: 4.2, r: 0.75, rise: 0.38 };
/** Periodo de oscilación de los péndulos (s) y amplitud (rad). */
export const PENDULUM_PERIOD = 3.4;
export const PENDULUM_SWING = 1.15;
/** Largo de la cuerda del péndulo y altura del eje sobre el camino (m). */
export const PENDULUM_ARM = 6.5;
export const PENDULUM_PIVOT = 8.2;

const hazardCache = new Map<ArenaTrackId, ArenaHazards>();

export function arenaHazards(id: ArenaTrackId): ArenaHazards {
  const hit = hazardCache.get(id);
  if (hit) return hit;
  const tr = arenaTracks()[id];
  const n = tr.path.length;
  const pose = (f: number, side = 0): HazardPose => {
    const i = Math.round(f * n) % n;
    const a = tr.path[(i - 1 + n) % n]!;
    const b = tr.path[(i + 1) % n]!;
    const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
    // Lateral: derecha del sentido de marcha = (cos yaw, −sin yaw).
    const [px, pz] = tr.path[i]!;
    return { x: px + Math.cos(yaw) * side, z: pz - Math.sin(yaw) * side, y: tr.pathH[i]!, yaw };
  };
  const poseAt = (i: number) => pose((((i % n) + n) % n) / n);
  const L = HAZARD_LAYOUT[id];
  const ground = (x: number, z: number) => Math.max(arenaHeight(x, z), -1e3);
  const out: ArenaHazards = {
    pendulums: L.pendulums.flatMap(([f, count], k) => Array.from({ length: count }, (_, j) => ({ ...pose(f + (j * 2) / n), phase: k * 1.7 + (j * Math.PI) / 2 }))),
    // Charcos algo corridos a un lado: se pueden esquivar en parte (si vas con cuidado).
    mud: L.mud.map((f, k) => ({ ...pose(f, k % 2 ? 2.5 : -2.5), r: 9 })),
    boosts: L.boosts.map((f) => pose(f)),
    // Chicana: dos rocas a lados opuestos, separadas ~15 m.
    rocks: L.rocks.flatMap((f, k) => [
      { ...pose(f, k % 2 ? 3.6 : -3.6), s: 1.25 },
      { ...pose(f + 15 / tr.length, k % 2 ? -3.6 : 3.6), s: 1.1 },
    ]),
    megas: L.mega.map((f) => {
      // Alineada con la cuerda del tramo (no con la tangente): en una curva suave queda centrada.
      const i = megaStart(tr.path, tr.pathH, tr.jumps, tr.bridge ? [...tr.waterIdx, tr.bridge.over, tr.bridge.under] : tr.waterIdx, f, tr.tunnels);
      const [ax, az] = tr.path[i]!;
      const [bx, bz] = tr.path[(i + MEGA_SPAN_IDX) % n]!;
      const yaw = Math.atan2(bx - ax, bz - az);
      const d = MEGA.rampLen + MEGA.gap + MEGA.landLen;
      return { x: ax, z: az, y: tr.pathH[i]!, yaw, yEnd: ground(ax + Math.sin(yaw) * d, az + Math.cos(yaw) * d) };
    }),
    tunnels: tr.tunnels.map((t) => {
      const segs: (HazardPose & { len: number })[] = [];
      for (let i = t.from; i < t.to; i++) {
        const [ax, az] = tr.path[i % n]!;
        const [bx, bz] = tr.path[(i + 1) % n]!;
        segs.push({ x: (ax + bx) / 2, z: (az + bz) / 2, y: (tr.pathH[i % n]! + tr.pathH[(i + 1) % n]!) / 2, yaw: Math.atan2(bx - ax, bz - az), len: Math.hypot(bx - ax, bz - az) + 0.6 });
      }
      return { kind: t.kind, cover: tunnelCover(t.kind), segs };
    }),
    whoops: L.whoops.flatMap((f) => Array.from({ length: WHOOPS.count }, (_, k) => pose(f + (k * WHOOPS.spacing) / tr.length))),
    repairs: L.repairs.map((f) => pose(f)),
    barrels: [],
    rails: [],
    // Muro de cubos 1.5 m dentro de la boca de entrada de cada túnel.
    breakWalls: tr.tunnels.map((t) => {
      const q = poseAt(t.from);
      return { ...q, x: q.x + Math.sin(q.yaw) * 1.5, z: q.z + Math.cos(q.yaw) * 1.5 };
    }),
  };
  out.barrels = placeBarrels(tr, L, out);
  // Dentro de los túneles (a oscuras): rocas caídas en chicana, barriles y un charco. Solo con los faros.
  for (const t of tr.tunnels) {
    const len = t.to - t.from;
    const at = (q: number, side: number) => {
      const p = poseAt(t.from + Math.round(len * q));
      return { ...p, x: p.x + Math.cos(p.yaw) * side, z: p.z - Math.sin(p.yaw) * side };
    };
    // Pegadas a la pared (sin hueco donde atorarse): estorban de un lado, el carril libre es de ~3 m.
    out.rocks.push({ ...at(0.3, 5.6), s: 1 }, { ...at(0.3 + 3 / len, -5.6), s: 1 });
    out.barrels.push(at(0.52, -4.2), at(0.52 + 0.3 / len, -3.6), at(0.55, 4.4));
    out.mud.push({ ...at(0.75, 1.5), r: 7 });
    if (len > 34) out.rocks.push({ ...at(0.9, -5.6), s: 1 });
  }
  out.rails = railZones(tr, L, out);
  // Turbo antes de cada mega rampa: sin él no se llega al otro lado.
  for (const m of out.megas) out.boosts.push({ x: m.x - Math.sin(m.yaw) * MEGA.boostBefore, z: m.z - Math.cos(m.yaw) * MEGA.boostBefore, y: m.y, yaw: m.yaw });
  hazardCache.set(id, out);
  return out;
}

/** Cada cuántos puntos del trazado (≈5 m) hay barriles bomba. */
const BARREL_EVERY = 7;

/** Índice del trazado más cercano a un punto. */
function nearestIdx(tr: ArenaTrack, x: number, z: number) {
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < tr.path.length; i++) {
    const d = (tr.path[i]![0] - x) ** 2 + (tr.path[i]![1] - z) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

/**
 * Tramos con barandal: alrededor de martillos, rocas, charcos, lomitas, ríos, hielo y la entrada de
 * los túneles. No en el puente (ya tiene), ni en mega rampas, saltos o dentro de los túneles.
 */
function railZones(tr: ArenaTrack, L: Layout, hz: ArenaHazards) {
  const n = tr.path.length;
  const want = new Uint8Array(n);
  const block = new Uint8Array(n);
  const set = (arr: Uint8Array, c: number, a: number, b: number) => {
    for (let k = a; k <= b; k++) arr[(((c + k) % n) + n) % n] = 1;
  };
  const fi = (f: number) => Math.round(f * n);
  for (const [f, count] of L.pendulums) set(want, fi(f), -5, count * 2 + 4);
  for (const r of hz.rocks) set(want, nearestIdx(tr, r.x, r.z), -4, 4);
  for (const m of hz.mud) set(want, nearestIdx(tr, m.x, m.z), -4, 4);
  for (const f of L.whoops) set(want, fi(f), -3, 8);
  for (const w of tr.waterIdx) set(want, w, -9, 9);
  for (const t of tr.ice) set(want, t.from, -2, t.to - t.from + 2);
  for (const t of tr.tunnels) {
    if (t.kind === "hill") set(want, t.from, -12, -1);
    set(block, t.from, -(t.kind === "under" ? TUNNEL.ramp : 0), t.to - t.from + (t.kind === "under" ? TUNNEL.ramp : 0));
  }
  for (const j of tr.jumps) set(block, j, -5, 8);
  for (const m of hz.megas) set(block, nearestIdx(tr, m.x, m.z), -7, MEGA_SPAN_IDX + 3);
  if (tr.bridge) {
    set(block, tr.bridge.over, -RAIL_BRIDGE, RAIL_BRIDGE);
    set(block, tr.bridge.under, -3, 3);
  }
  set(block, 0, -4, 6); // salida y meta
  const out: { from: number; to: number }[] = [];
  let start = -1;
  for (let i = 0; i <= n; i++) {
    const on = i < n && want[i] && !block[i];
    if (on && start < 0) start = i;
    if (!on && start >= 0) {
      if (i - start >= 3) out.push({ from: start, to: i });
      start = -1;
    }
  }
  return out;
}
/** El puente ya trae barandal en ±15 puntos; las rampas bajas, hasta ±22. */
const RAIL_BRIDGE = 22;

/**
 * Barriles bomba repartidos por la pista: cada ~45 m, en parejas a un lado (alternando) y de vez en
 * cuando uno solo cerca del centro, sin caer sobre otras trampas, saltos, el puente, el agua ni los túneles.
 */
function placeBarrels(tr: ArenaTrack, L: Layout, hz: ArenaHazards): HazardPose[] {
  const n = tr.path.length;
  const busy = new Uint8Array(n);
  const mark = (c: number, a: number, b: number) => {
    for (let k = a; k <= b; k++) busy[(((c + k) % n) + n) % n] = 1;
  };
  const fi = (f: number) => Math.round(f * n);
  for (const [f, count] of L.pendulums) mark(fi(f), -3, count * 2 + 2);
  for (const f of [...L.mud, ...L.boosts, ...L.repairs]) mark(fi(f), -3, 3);
  for (const f of L.rocks) mark(fi(f), -2, 5);
  for (const f of L.whoops) mark(fi(f), -2, 7);
  for (const t of tr.tunnels) mark(t.from, -(t.kind === "under" ? TUNNEL.ramp : 0) - 6, t.to - t.from + (t.kind === "under" ? TUNNEL.ramp : 0) + 4);
  for (const j of tr.jumps) mark(j, -6, 6);
  for (const w of tr.waterIdx) mark(w, -10, 10);
  if (tr.bridge) {
    mark(tr.bridge.over, -26, 26);
    mark(tr.bridge.under, -8, 8);
  }
  for (const m of hz.megas) {
    let best = 0;
    let bd = Infinity;
    tr.path.forEach(([x, z], i) => {
      const d = (x - m.x) ** 2 + (z - m.z) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    mark(best, -8, MEGA_SPAN_IDX + 4);
  }
  mark(0, -6, 14);
  const out: HazardPose[] = [];
  const at = (i: number, side: number, along = 0): HazardPose => {
    const a = tr.path[(i - 1 + n) % n]!;
    const b = tr.path[(i + 1) % n]!;
    const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
    const [px, pz] = tr.path[i]!;
    return { x: px + Math.cos(yaw) * side + Math.sin(yaw) * along, z: pz - Math.sin(yaw) * side + Math.cos(yaw) * along, y: tr.pathH[i]!, yaw };
  };
  let k = 0;
  for (let c = 18; c < n - 8; c += BARREL_EVERY) {
    let i = -1;
    for (let d = 0; d < 7 && i < 0; d++) if (!busy[c + d]) i = c + d;
    if (i < 0) continue;
    k++;
    const sideSign = k % 2 ? 1 : -1;
    if (k % 4 === 0) out.push(at(i, (hash(i, 7) - 0.5) * 2.5));
    else {
      const side = sideSign * (ARENA.road - 2.3);
      out.push(at(i, side), at(i, side - sideSign * 0.2, 1.4));
    }
  }
  return out;
}

/** Hielo bajo (x, z) en la pista activa (0..1): con `all` (carrera "pista congelada") todo el mapa. */
export const iceMode = { all: false };
export function arenaIceAt(x: number, z: number): number {
  if (!active) return 0;
  if (iceMode.all) return 1;
  const tr = arenaTracks()[active];
  if (!tr.ice.length) return 0;
  const n = tr.path.length;
  let best = 0;
  for (const p of tr.ice) {
    for (let i = p.from; i <= p.to; i++) {
      const [px, pz] = tr.path[i % n]!;
      const d = Math.hypot(x - px, z - pz);
      if (d < ARENA.road + 2.5) {
        // Bordes del tramo: entra y sale de a poco.
        const edge = Math.min(i - p.from, p.to - i);
        best = Math.max(best, Math.min(1, 0.35 + edge * 0.22));
        if (best >= 1) return 1;
      }
    }
  }
  return best;
}

/** Ángulo de un péndulo en el instante t (s del reloj de la carrera). */
export const pendulumAngle = (t: number, phase: number) => PENDULUM_SWING * Math.sin((t / PENDULUM_PERIOD) * Math.PI * 2 + phase);

/** Barro/arena/nieve bajo (x, z) en la pista activa (0..1), para el agarre y el arrastre del coche. */
export function arenaMudAt(x: number, z: number): number {
  if (!active) return 0;
  let m = 0;
  for (const p of arenaHazards(active).mud) {
    const d = Math.hypot(x - p.x, z - p.z) / p.r;
    if (d < 1) m = Math.max(m, 1 - smooth(0.55, 1, d));
  }
  // Lagos de lodo: el fondo es barro (algo menos que un charco: además ya frena el agua).
  for (const f of arenaTracks()[active].fords) {
    if (!f.mud) continue;
    const d = Math.hypot(x - f.position[0], z - f.position[1]) / (f.radius * 0.85);
    if (d < 1) m = Math.max(m, 0.7 * (1 - smooth(0.6, 1, d)));
  }
  return m;
}
