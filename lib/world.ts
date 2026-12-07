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
  return false;
}
