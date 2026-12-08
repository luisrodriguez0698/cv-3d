/**
 * Diseño del mundo: posición de cada zona, carreteras y utilidades de colocación.
 * Las coordenadas están en metros; Y es arriba, -Z es "norte".
 */

export type ZoneId = "proyectos" | "experiencia" | "skills" | "contacto" | "trayectoria" | "lab";

export interface Zone {
  id: ZoneId;
  name: string;
  emoji: string;
  color: string;
  /** Ángulo (grados) sobre la carretera circular. 0 = este, -90 = norte. */
  angle: number;
  position: [number, number]; // x, z
}

export const ISLAND_RADIUS = 150;
export const RING_RADIUS = 95;
export const PLAZA_RADIUS = 16;
export const ROAD_WIDTH = 9;
export const ZONE_PAD_RADIUS = 24;

const onRing = (deg: number, r = RING_RADIUS): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [Math.round(Math.cos(a) * r * 100) / 100, Math.round(Math.sin(a) * r * 100) / 100];
};

const zoneDefs: Omit<Zone, "position">[] = [
  { id: "proyectos", name: "Proyectos", emoji: "🖼️", color: "#ff6b5b", angle: -90 },
  { id: "experiencia", name: "Experiencia", emoji: "🏢", color: "#4f8cff", angle: -20 },
  { id: "skills", name: "Skills", emoji: "🧱", color: "#22c38e", angle: 45 },
  { id: "contacto", name: "Contacto", emoji: "📬", color: "#ffb020", angle: 115 },
  { id: "trayectoria", name: "Trayectoria", emoji: "🛣️", color: "#c86bff", angle: 180 },
  { id: "lab", name: "Laboratorio", emoji: "🧪", color: "#18c1d6", angle: -140 },
];

export const ZONES: Zone[] = zoneDefs.map((z) => ({ ...z, position: onRing(z.angle, RING_RADIUS + 18) }));

export const zoneById = (id: ZoneId): Zone => {
  const z = ZONES.find((zone) => zone.id === id);
  if (!z) throw new Error(`Zona desconocida: ${id}`);
  return z;
};

/** Segmento de carretera recta (de la plaza hacia cada zona). */
export interface RoadSegment {
  from: [number, number];
  to: [number, number];
}

export const RADIAL_ROADS: RoadSegment[] = ZONES.map((z) => ({
  from: onRing(z.angle, PLAZA_RADIUS - 1),
  to: onRing(z.angle, RING_RADIUS),
}));

/** Punto de aparición del coche en la plaza central, mirando al norte (hacia Proyectos). */
export const SPAWN = { position: [0, 1.6, 6] as [number, number, number], yaw: Math.PI };

/** Punto de aparición delante de una zona, mirando hacia ella desde la carretera circular. */
export function spawnForZone(id: ZoneId): { position: [number, number, number]; yaw: number } {
  const z = zoneById(id);
  // La Trayectoria se recorre desde la plaza hacia fuera (de lo más antiguo a lo más reciente).
  if (id === "trayectoria") {
    const [sx, sz] = onRing(z.angle, PLAZA_RADIUS + 2);
    return { position: [sx, 1.6, sz], yaw: Math.atan2(Math.cos((z.angle * Math.PI) / 180), Math.sin((z.angle * Math.PI) / 180)) };
  }
  const [x, zz] = onRing(z.angle, RING_RADIUS - 4);
  // Mirar desde el punto de aparición hacia el centro de la zona.
  const dx = z.position[0] - x;
  const dz = z.position[1] - zz;
  return { position: [x, 1.6, zz], yaw: Math.atan2(dx, dz) };
}

/** Rampas: posición (x,z), giro (yaw) e inclinación. */
export const RAMPS: { position: [number, number]; yaw: number; size: [number, number]; tilt: number }[] = [
  { position: [0, -50], yaw: Math.PI, size: [7, 9], tilt: 0.26 },
  { position: [45, 20], yaw: -Math.PI / 4 + Math.PI, size: [6, 8], tilt: 0.3 },
  { position: [-26, 30], yaw: 0.9, size: [6, 8], tilt: 0.22 },
  { position: [55, -60], yaw: 2.2, size: [8, 10], tilt: 0.34 },
];

// ── Objetos destructibles ───────────────────────────────────────

const along = (zoneIdx: number, dist: number, side = 0): [number, number] => {
  const road = RADIAL_ROADS[zoneIdx]!;
  const [ax, az] = road.from;
  const [bx, bz] = road.to;
  const len = Math.hypot(bx - ax, bz - az);
  const dx = (bx - ax) / len;
  const dz = (bz - az) / len;
  return [ax + dx * dist - dz * side, az + dz * dist + dx * side];
};

const roadYaw = (zoneIdx: number) => {
  const road = RADIAL_ROADS[zoneIdx]!;
  return Math.atan2(road.to[0] - road.from[0], road.to[1] - road.from[1]);
};

// ── Camino de tierra al mirador ─────────────────────────────────

const polarDeg = (deg: number, r: number): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [Math.cos(a) * r, Math.sin(a) * r];
};

/**
 * Brecha de terracería que sale de la carretera circular y sube a la cima entre
 * Proyectos y Experiencia (≈ 28 m). Dos tramos para que la pendiente sea suave (~17°).
 */
/** Polilínea con la curva de herradura redondeada (Bézier) para poder tomarla en 4x4. */
function roundedTrail(a: [number, number], m: [number, number], b: [number, number], cut: number): [number, number][] {
  const l1 = Math.hypot(m[0] - a[0], m[1] - a[1]);
  const l2 = Math.hypot(b[0] - m[0], b[1] - m[1]);
  const p1: [number, number] = [m[0] - ((m[0] - a[0]) / l1) * cut, m[1] - ((m[1] - a[1]) / l1) * cut];
  const p2: [number, number] = [m[0] + ((b[0] - m[0]) / l2) * cut, m[1] + ((b[1] - m[1]) / l2) * cut];
  const out: [number, number][] = [a, p1];
  for (let i = 1; i < 8; i++) {
    const t = i / 8;
    const u = 1 - t;
    out.push([u * u * p1[0] + 2 * u * t * m[0] + t * t * p2[0], u * u * p1[1] + 2 * u * t * m[1] + t * t * p2[1]]);
  }
  out.push(p2, b);
  return out;
}

export const TRAIL = {
  points: roundedTrail(polarDeg(-70, RING_RADIUS + 4.5), polarDeg(-38, 121), polarDeg(-52, 132), 13),
  width: 6.5,
};
/** Mirador en la cima (final del camino). */
export const LOOKOUT = { position: TRAIL.points[TRAIL.points.length - 1]!, radius: 8 };

/** Distancia al eje del camino y recorrido acumulado (m) en el punto más cercano. */
export function trailDistance(x: number, z: number): { d: number; s: number; length: number } {
  let best = Infinity;
  let bestS = 0;
  let acc = 0;
  for (let i = 1; i < TRAIL.points.length; i++) {
    const [ax, az] = TRAIL.points[i - 1]!;
    const [bx, bz] = TRAIL.points[i]!;
    const abx = bx - ax;
    const abz = bz - az;
    const len = Math.hypot(abx, abz);
    const t = Math.max(0, Math.min(1, ((x - ax) * abx + (z - az) * abz) / (len * len)));
    const d = Math.hypot(x - (ax + abx * t), z - (az + abz * t));
    if (d < best) {
      best = d;
      bestS = acc + t * len;
    }
    acc += len;
  }
  return { d: best, s: bestS, length: acc };
}

// ── Arroyo con vado ─────────────────────────────────────────────

/**
 * Arroyo poco profundo que nace junto a la carretera circular (sur) y baja hasta una laguna
 * cerca de la plaza, sin cruzar carreteras. Se puede vadear en 4x4 (≈ 0.7 m de agua).
 */
export const CREEK = {
  points: [polarDeg(68, 80), polarDeg(80, 70), polarDeg(72, 56), polarDeg(86, 44), polarDeg(80, 33)] as [number, number][],
  /** Laguna al final (centro = último punto). */
  pondRadius: 7,
  /** Media anchura del cauce y hasta dónde llegan los taludes (m). */
  bed: 3,
  bank: 8,
};

/** Distancia al eje del arroyo (incluida la laguna, que cuenta como cauce más ancho). */
export function creekDistance(x: number, z: number): { d: number; cx: number; cz: number } {
  let best = Infinity;
  let cx = 0;
  let cz = 0;
  for (let i = 1; i < CREEK.points.length; i++) {
    const [ax, az] = CREEK.points[i - 1]!;
    const [bx, bz] = CREEK.points[i]!;
    const abx = bx - ax;
    const abz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * abx + (z - az) * abz) / (abx * abx + abz * abz)));
    const px = ax + abx * t;
    const pz = az + abz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best) {
      best = d;
      cx = px;
      cz = pz;
    }
  }
  const pond = CREEK.points[CREEK.points.length - 1]!;
  const dp = Math.hypot(x - pond[0], z - pond[1]) - (CREEK.pondRadius - CREEK.bed);
  if (dp < best) return { d: Math.max(0, dp), cx: pond[0], cz: pond[1] };
  return { d: best, cx, cz };
}

// ── Sierra (península montañosa al suroeste) ────────────────────

/**
 * Coordenadas locales de la sierra: `s` = distancia desde el centro de la isla en la dirección
 * SIERRA_ANGLE (hacia fuera) y `t` = desplazamiento lateral.
 */
export const SIERRA_ANGLE = 148;
const SA = (SIERRA_ANGLE * Math.PI) / 180;
const SU: [number, number] = [Math.cos(SA), Math.sin(SA)];
const SV: [number, number] = [-Math.sin(SA), Math.cos(SA)];
/** Punto del mundo a partir de coordenadas (s, t) de la sierra. */
export const sierraPoint = (s: number, t: number): [number, number] => [SU[0] * s + SV[0] * t, SU[1] * s + SV[1] * t];

/** La península: un círculo de tierra pegado a la isla (se unen con una curva suave). */
export const SIERRA = { center: sierraPoint(185, 0), radius: 72 };

/** Punto de una polilínea con atributos: [x, z, ...valores]. */
export type PolyPoint = number[];

/** Punto más cercano de una polilínea: distancia, avance acumulado y valores interpolados. */
export function polyNearest(points: PolyPoint[], x: number, z: number): { d: number; s: number; v: number[]; dir: [number, number] } {
  let best = Infinity;
  let bestS = 0;
  let bi = 1;
  let bt = 0;
  let acc = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const abx = b[0]! - a[0]!;
    const abz = b[1]! - a[1]!;
    const len2 = abx * abx + abz * abz;
    const t = Math.max(0, Math.min(1, ((x - a[0]!) * abx + (z - a[1]!) * abz) / len2));
    const d = Math.hypot(x - (a[0]! + abx * t), z - (a[1]! + abz * t));
    const len = Math.sqrt(len2);
    if (d < best) {
      best = d;
      bestS = acc + t * len;
      bi = i;
      bt = t;
    }
    acc += len;
  }
  const a = points[bi - 1]!;
  const b = points[bi]!;
  const v: number[] = [];
  for (let k = 2; k < a.length; k++) v.push(a[k]! + (b[k]! - a[k]!) * bt);
  const l = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!) || 1;
  return { d: best, s: bestS, v, dir: [(b[0]! - a[0]!) / l, (b[1]! - a[1]!) / l] };
}

/** Polilínea en coordenadas de la sierra → mundo (conserva los valores extra). */
const sierraPoly = (pts: number[][]): PolyPoint[] => pts.map(([s, t, ...rest]) => [...sierraPoint(s!, t!), ...rest]);

/** Carretera asfaltada de la sierra: [x, z, altura]. Sube a un puerto y cruza el cañón por el puente. */
export const SIERRA_ROAD = {
  points: sierraPoly([
    [97, 0, 0],
    [112, 0, 1.5],
    [126, 0, 4],
    [140, 0, 6],
    [160, 0, 6],
    [180, 0, 6],
    [200, 0, 6],
    [210, 0, 6.5],
  ]),
  width: 9,
};
/** Explanada al final de la carretera (mirador del cañón). */
export const SIERRA_PLAZA = { position: sierraPoint(214, 0), radius: 9 };

/** Camino de tierra: sale de la carretera, cruza el río por el puente de madera y trepa a la cumbre (4L). */
export const SIERRA_TRAIL = {
  points: sierraPoly([
    [146, 0, 6],
    [152, -14, 5],
    [162, -28, 3.6],
    [176, -38, 2.9],
    [186, -41, 2.9],
    [204, -45, 2.9],
    [214, -45, 4],
    [228, -42, 9],
    [238, -31, 14],
    [238, -17, 19],
    [229, -10, 23],
  ]),
  width: 6,
};
/** Cumbre de la sierra (final del camino de tierra). */
export const SUMMIT = { position: sierraPoint(226, -9), radius: 7, height: 23 };

/**
 * Río: [x, z, nivel del agua, media anchura del cauce, ancho de los taludes].
 * Nace en la sierra, pasa bajo el puente de concreto (cañón) y bajo el de madera, y desemboca en el mar.
 */
export const RIVER = {
  points: sierraPoly([
    [228, 50, 4.6, 2.2, 7],
    [206, 32, 3.8, 3, 9],
    [186, 14, 2, 4, 11],
    [180, 0, 1, 4, 12],
    [183, -20, 0.7, 4, 10],
    [195, -43, 0.45, 3, 6],
    [205, -62, 0, 3.5, 7],
    [213, -86, -1.2, 4, 8],
  ]),
};

export interface Bridge {
  kind: "concrete" | "wood";
  from: [number, number];
  to: [number, number];
  /** Altura de la superficie del tablero. */
  deck: number;
  width: number;
}
export const BRIDGES: Bridge[] = [
  { kind: "concrete", from: sierraPoint(160, 0), to: sierraPoint(200, 0), deck: 6.05, width: 10 },
  { kind: "wood", from: sierraPoint(184, -40.5), to: sierraPoint(206, -45.4), deck: 2.95, width: 5.5 },
];

/** Lodazal en el camino de tierra, justo antes de la subida (pide 4x4). */
const TRAIL_MUD = sierraPoint(220, -44.5);

/** Aparición en la entrada de la sierra (en la carretera, mirando hacia el puerto). */
export const SIERRA_SPAWN = { position: [...sierraPoint(112, 0)] as [number, number], yaw: Math.atan2(SU[0], SU[1]) };

/** ¿Está el punto en la carretera asfaltada de la sierra (o su explanada)? */
export function onSierraRoad(x: number, z: number, margin = 0) {
  if (Math.hypot(x - SIERRA_PLAZA.position[0], z - SIERRA_PLAZA.position[1]) < SIERRA_PLAZA.radius + margin) return true;
  return polyNearest(SIERRA_ROAD.points, x, z).d < SIERRA_ROAD.width / 2 + margin;
}

/** Distancia al centro del río (con nivel del agua, cauce y taludes interpolados). */
export function riverNearest(x: number, z: number) {
  const n = polyNearest(RIVER.points, x, z);
  return { d: n.d, water: n.v[0]!, bed: n.v[1]!, bank: n.v[2]! };
}

// ── Desierto (península de dunas al este) ───────────────────────

/**
 * Coordenadas locales del desierto, como en la sierra: `s` = distancia desde el centro de la isla
 * en la dirección DESERT_ANGLE y `t` = desplazamiento lateral.
 */
export const DESERT_ANGLE = 10;
const DA = (DESERT_ANGLE * Math.PI) / 180;
const DU: [number, number] = [Math.cos(DA), Math.sin(DA)];
const DV: [number, number] = [-Math.sin(DA), Math.cos(DA)];
export const desertPoint = (s: number, t: number): [number, number] => [DU[0] * s + DV[0] * t, DU[1] * s + DV[1] * t];
const desertPoly = (pts: number[][]): PolyPoint[] => pts.map(([s, t, ...rest]) => [...desertPoint(s!, t!), ...rest]);

/** La península del desierto (se une a la isla por un cañón que cruza la cordillera). */
export const DESERT = { center: desertPoint(212, 0), radius: 80, floor: 2.5 };

/** Pista de tierra: [x, z, altura]. Cruza la cordillera por un cañón y baja al oasis. */
export const DESERT_ROAD = {
  points: desertPoly([
    [97, 0, 0],
    [112, 0, 1.6],
    [128, 0, 3.4],
    [146, 0, 4],
    [162, 3, 3],
    [178, 9, 2.5],
    [196, 9, 2.5],
    [208, 2, 2.5],
  ]),
  width: 7,
};

/** Oasis: explanada con palmeras alrededor de una laguna poco profunda. */
export const OASIS = { position: desertPoint(226, -6), radius: 9, plaza: 17, water: DESERT.floor - 0.5 };

/**
 * Mesetas de roca roja: [s, t, radio de la cima, altura]. La "Mesa del Águila" tiene una rampa
 * de tierra por un costado (sube en 4L) con bandera y logro arriba.
 */
export const MESAS: { position: [number, number]; radius: number; height: number; ramp?: { dir: [number, number]; length: number; width: number } }[] = [
  { position: desertPoint(244, 38), radius: 11, height: 11, ramp: { dir: (() => { const [x, z] = desertPoint(-1, -0.35); const l = Math.hypot(x, z); return [x / l, z / l] as [number, number]; })(), length: 40, width: 8 } },
  { position: desertPoint(186, -44), radius: 9, height: 13 },
  { position: desertPoint(170, 40), radius: 6, height: 15 },
  { position: desertPoint(258, -30), radius: 7, height: 9 },
  { position: desertPoint(214, -58), radius: 4, height: 8 },
];
export const EAGLE_MESA = MESAS[0]!;

/** Aparición en la pista del desierto, mirando hacia el cañón. */
export const DESERT_SPAWN = { position: [...desertPoint(112, 0)] as [number, number], yaw: Math.atan2(DU[0], DU[1]) };

/** ¿(x, z) está en la zona del desierto (o su cañón de entrada)? */
export function inDesert(x: number, z: number, margin = 0) {
  return Math.hypot(x - DESERT.center[0], z - DESERT.center[1]) < DESERT.radius + margin;
}

/** ¿Está el punto en la pista del desierto (o la explanada del oasis)? */
export function onDesertRoad(x: number, z: number, margin = 0) {
  if (Math.hypot(x - OASIS.position[0], z - OASIS.position[1]) < OASIS.plaza + margin) return true;
  return polyNearest(DESERT_ROAD.points, x, z).d < DESERT_ROAD.width / 2 + margin;
}

// ── Lodazales ───────────────────────────────────────────────────

/**
 * Charcos de lodo en prados planos, fuera de carreteras y de la ruta del rally.
 * En 2H uno se queda atascado; en 4H se sale despacio y en 4L sin problema.
 */
export const MUD_PITS: { position: [number, number]; radius: number }[] = [
  { position: [40, 0], radius: 7 },
  { position: [-39, 39], radius: 8 },
  { position: [-53, -14], radius: 6.5 },
  { position: [-68, 18], radius: 6 },
  { position: TRAIL_MUD, radius: 6 },
];

const smooth01 = (t: number) => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};

/** Cuánto lodo hay en (x, z): 1 en el centro de un lodazal, 0 fuera (borde suave). */
export function mudAt(x: number, z: number): number {
  let m = 0;
  for (const p of MUD_PITS) {
    const d = Math.hypot(x - p.position[0], z - p.position[1]) / p.radius;
    if (d < 1) m = Math.max(m, 1 - smooth01((d - 0.55) / 0.45));
  }
  return m;
}

// ── Rally contrarreloj ──────────────────────────────────────────

/**
 * Salida en la carretera de Proyectos (hacia el norte, salta la rampa), vuelta a la isla
 * campo a través y por la circular, y meta arriba en el mirador.
 * Los puntos evitan muros, barriles explosivos y zonas para no acabar la carrera de un golpe.
 */
export const RALLY = {
  start: { position: [0, -24] as [number, number], yaw: Math.PI },
  checkpoints: [
    [0, -66], // tras la rampa
    polarDeg(-55, RING_RADIUS), // circular
    [75, -10], // campo a través
    polarDeg(76, 63), // el vado del arroyo
    polarDeg(80, RING_RADIUS), // circular (sur)
    [-50, 52], // campo a través
    polarDeg(205, RING_RADIUS), // circular (oeste)
    polarDeg(-118, RING_RADIUS), // circular, por la entrada del Laboratorio
    TRAIL.points[0]!, // pie del camino de tierra
    LOOKOUT.position, // meta: el mirador
  ] as [number, number][],
  /** Radio (m) para dar por pasado un punto de control. */
  radius: 9,
};

/** Muros de ladrillos atravesando carreteras (para estrellarse contra ellos). */
export const BRICK_WALLS: { position: [number, number]; yaw: number; cols: number; rows: number }[] = [
  { position: along(1, 52), yaw: roadYaw(1), cols: 9, rows: 5 }, // camino a Experiencia
  { position: along(3, 45), yaw: roadYaw(3), cols: 9, rows: 4 }, // camino a Contacto
];

/** Pirámides de cajas. */
export const CRATE_STACKS: { position: [number, number]; yaw: number }[] = [
  { position: [24, -22], yaw: 0.3 },
  { position: [-14, -30], yaw: -0.4 },
  { position: along(2, 60, 9), yaw: roadYaw(2) },
  { position: along(4, 40, -9), yaw: roadYaw(4) },
];

/** Filas de conos sobre las carreteras. */
export const CONE_LINES: { from: [number, number]; to: [number, number]; count: number }[] = [
  { from: along(0, 20, -2.5), to: along(0, 40, -2.5), count: 8 },
  { from: along(5, 25, 2.5), to: along(5, 50, 2.5), count: 9 },
  { from: along(2, 20, 0), to: along(2, 34, 0), count: 6 },
];

/** Grupos de barriles. */
export const BARREL_GROUPS: [number, number][] = [
  [30, 8],
  [-22, 30],
  along(5, 62, -8),
  along(1, 30, -8),
];

/** Barriles explosivos (rojos): agrupados para provocar reacciones en cadena. */
export const EXPLOSIVE_BARRELS: [number, number][] = [
  [27, 4], [28.5, 5.5], [26, 6],
  along(2, 66, -7), along(2, 67.5, -8.2),
  [-32, 20], [-33.5, 21], [-31, 22],
  along(0, 55, 7), along(0, 56.5, 8),
  along(3, 60, -7.5),
  along(5, 58, 7), along(5, 59.5, 8.3),
];

/** Pirámides de cajas extra y grupos de barriles para más caos. */
export const EXTRA_CRATES: { position: [number, number]; yaw: number }[] = [
  { position: along(0, 66, -8), yaw: roadYaw(0) },
  { position: along(3, 30, 9), yaw: roadYaw(3) },
  { position: along(1, 70, 9), yaw: roadYaw(1) },
];

/**
 * Pilas de cajas de cartón: muy ligeras, solo para empujar y desordenar.
 * No explotan ni dañan el coche.
 */
export const CARDBOARD_PILES: [number, number][] = [
  along(0, 28, 7.5), along(0, 48, -7.5),
  along(1, 22, -7.5), along(1, 62, 7.5),
  along(2, 46, 7.5),
  along(3, 18, 7.5),
  along(5, 22, 7.5), [-12, -20],
  along(5, 40, -7.5),
  [12, 22],
];

/** Farolas a ambos lados de las carreteras radiales. */
export const LAMPS: { x: number; z: number }[] = (() => {
  const out: { x: number; z: number }[] = [];
  for (const road of RADIAL_ROADS) {
    const [ax, az] = road.from;
    const [bx, bz] = road.to;
    const len = Math.hypot(bx - ax, bz - az);
    const dx = (bx - ax) / len;
    const dz = (bz - az) / len;
    for (let d = 10; d < len - 8; d += 22) {
      for (const s of [-1, 1]) {
        out.push({ x: ax + dx * d - dz * s * (ROAD_WIDTH / 2 + 1.4), z: az + dz * d + dx * s * (ROAD_WIDTH / 2 + 1.4) });
      }
    }
  }
  return out;
})();

export const PROP_SPOTS: [number, number][] = [
  ...CRATE_STACKS.map((c) => c.position),
  ...BARREL_GROUPS,
  ...EXPLOSIVE_BARRELS,
  ...CARDBOARD_PILES,
];

// ── Utilidades de colocación ────────────────────────────────────

/** Generador pseudoaleatorio determinista (mulberry32) para que el mundo sea siempre igual. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function distToSegment(px: number, pz: number, s: RoadSegment): number {
  const [ax, az] = s.from;
  const [bx, bz] = s.to;
  const abx = bx - ax;
  const abz = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / (abx * abx + abz * abz)));
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

/** ¿El punto está libre de carreteras, plaza, zonas y rampas? */
export function isFreeSpot(x: number, z: number, margin = 0): boolean {
  const r = Math.hypot(x, z);
  if (r < PLAZA_RADIUS + 6 + margin) return false;
  if (Math.abs(r - RING_RADIUS) < ROAD_WIDTH / 2 + 4 + margin) return false;
  for (const road of RADIAL_ROADS) if (distToSegment(x, z, road) < ROAD_WIDTH / 2 + 4 + margin) return false;
  for (const zone of ZONES) if (Math.hypot(x - zone.position[0], z - zone.position[1]) < ZONE_PAD_RADIUS + 4 + margin) return false;
  for (const ramp of RAMPS) if (Math.hypot(x - ramp.position[0], z - ramp.position[1]) < 10 + margin) return false;
  for (const p of PROP_SPOTS) if (Math.hypot(x - p[0], z - p[1]) < 8 + margin) return false;
  if (trailDistance(x, z).d < TRAIL.width / 2 + 3 + margin) return false;
  if (Math.hypot(x - LOOKOUT.position[0], z - LOOKOUT.position[1]) < LOOKOUT.radius + 4 + margin) return false;
  if (creekDistance(x, z).d < CREEK.bank + 2 + margin) return false;
  for (const p of MUD_PITS) if (Math.hypot(x - p.position[0], z - p.position[1]) < p.radius + 3 + margin) return false;
  // Sierra: carretera, camino, río, puentes y cumbre.
  if (Math.hypot(x - SIERRA.center[0], z - SIERRA.center[1]) < SIERRA.radius + 10) {
    if (onSierraRoad(x, z, 4 + margin)) return false;
    if (polyNearest(SIERRA_TRAIL.points, x, z).d < SIERRA_TRAIL.width / 2 + 3 + margin) return false;
    const rv = riverNearest(x, z);
    if (rv.d < rv.bed + 2 + margin) return false;
    if (Math.hypot(x - SUMMIT.position[0], z - SUMMIT.position[1]) < SUMMIT.radius + 3 + margin) return false;
  }
  // Desierto: pista, oasis y mesetas.
  if (Math.hypot(x - DESERT.center[0], z - DESERT.center[1]) < DESERT.radius + 70) {
    if (onDesertRoad(x, z, 4 + margin)) return false;
    for (const m of MESAS) if (Math.hypot(x - m.position[0], z - m.position[1]) < m.radius + 8 + margin) return false;
  }
  // Sin árboles en los arcos del rally.
  for (const c of RALLY.checkpoints) if (Math.hypot(x - c[0], z - c[1]) < 10 + margin) return false;
  return true;
}

/** ¿El punto está sobre asfalto (plaza, carretera circular o radiales)? */
export function isOnRoad(x: number, z: number): boolean {
  const r = Math.hypot(x, z);
  if (r < PLAZA_RADIUS) return true;
  if (Math.abs(r - RING_RADIUS) < ROAD_WIDTH / 2 + 0.3) return true;
  for (const road of RADIAL_ROADS) if (distToSegment(x, z, road) < ROAD_WIDTH / 2 + 0.3) return true;
  if (r > RING_RADIUS && r < 240 && onSierraRoad(x, z, 0.3)) return true;
  return false;
}
