/**
 * Distribución del contenido del CV dentro de cada zona y lista de elementos interactivos.
 * Todo se calcula a partir de data/cv.ts: si añades un proyecto o una empresa, aparece solo.
 */
import { cv } from "@/data/cv";
import { RADIAL_ROADS, ZONES, zoneById, type ZoneId } from "@/lib/world";

export type Vec2 = [number, number];

/**
 * Marco local de una zona: +lz se aleja de la isla, +lx es tangente.
 * El conductor llega desde lz negativo (desde la carretera circular).
 */
export function zoneFrame(id: ZoneId) {
  const z = zoneById(id);
  const a = (z.angle * Math.PI) / 180;
  const ox = Math.cos(a);
  const oz = Math.sin(a);
  const tx = -oz;
  const tz = ox;
  const toWorld = (lx: number, lz: number): Vec2 => [z.position[0] + tx * lx + ox * lz, z.position[1] + tz * lx + oz * lz];
  return { zone: z, toWorld };
}

/** Rumbo para que un objeto en `from` mire (su +Z) hacia `to`. */
export const yawTo = (from: Vec2, to: Vec2) => Math.atan2(to[0] - from[0], to[1] - from[1]);

/** Punto a `dist` metros delante de un objeto con ese rumbo. */
export const ahead = (p: Vec2, yaw: number, dist: number): Vec2 => [p[0] + Math.sin(yaw) * dist, p[1] + Math.cos(yaw) * dist];

// ── Proyectos: vallas en arco mirando a la entrada ──────────────

export const BILLBOARDS = (() => {
  const { toWorld } = zoneFrame("proyectos");
  const n = cv.projects.length;
  const focus = toWorld(0, -12);
  return cv.projects.map((p, i) => {
    const phi = n === 1 ? 0 : (-62 + (124 * i) / (n - 1)) * (Math.PI / 180);
    const pos = toWorld(15 * Math.sin(phi), 15 * Math.cos(phi) - 3);
    const yaw = yawTo(pos, focus);
    return { project: p, position: pos, yaw, scale: p.featured ? 1.15 : 1 };
  });
})();

// ── Experiencia: un edificio por empresa ───────────────────────

export const BUILDINGS = (() => {
  const { toWorld } = zoneFrame("experiencia");
  const n = cv.experience.length;
  const focus = toWorld(0, -14);
  return cv.experience.map((e, i) => {
    const phi = n === 1 ? 0 : (-58 + (116 * i) / (n - 1)) * (Math.PI / 180);
    const pos = toWorld(15 * Math.sin(phi), 15 * Math.cos(phi) - 2);
    // El más reciente es el más alto.
    const height = 17 - (i * 7) / Math.max(1, n - 1);
    return { job: e, position: pos, yaw: yawTo(pos, focus), height };
  });
})();

// ── Skills: pirámides de bloques por categoría ─────────────────

export const SKILL_STACKS = (() => {
  const { toWorld } = zoneFrame("skills");
  const cats = ["frontend", "backend", "herramientas", "blandas"] as const;
  const used = cats.filter((c) => cv.skills.some((s) => s.category === c));
  const focus = toWorld(0, -16);
  return used.map((cat, i) => {
    const phi = used.length === 1 ? 0 : (-50 + (100 * i) / (used.length - 1)) * (Math.PI / 180);
    const pos = toWorld(12 * Math.sin(phi), 12 * Math.cos(phi) - 1);
    return { category: cat, skills: cv.skills.filter((s) => s.category === cat), position: pos, yaw: yawTo(pos, focus) };
  });
})();

// ── Trayectoria: hitos a lo largo de la carretera ──────────────

export const MILESTONES = (() => {
  const road = RADIAL_ROADS[ZONES.findIndex((z) => z.id === "trayectoria")]!;
  const [ax, az] = road.from;
  const [bx, bz] = road.to;
  const len = Math.hypot(bx - ax, bz - az);
  const dx = (bx - ax) / len;
  const dz = (bz - az) / len;
  const items = [...cv.timeline].sort((a, b) => a.year - b.year);
  const lampDistances = [10, 32, 54, 76];
  return items.map((m, i) => {
    let d = 14 + (58 * i) / Math.max(1, items.length - 1);
    if (lampDistances.some((l) => Math.abs(l - d) < 3)) d += 3.5;
    const side = i % 2 === 0 ? 1 : -1;
    const roadPoint: Vec2 = [ax + dx * d, az + dz * d];
    const pos: Vec2 = [roadPoint[0] - dz * side * 8, roadPoint[1] + dx * side * 8];
    return { milestone: m, position: pos, yaw: yawTo(pos, roadPoint), roadPoint };
  });
})();

// ── Puntos únicos por zona ─────────────────────────────────────

export const TIMELINE_PODIUM = (() => {
  const { toWorld } = zoneFrame("trayectoria");
  const pos = toWorld(0, 3);
  return { position: pos, yaw: yawTo(pos, toWorld(0, -10)) };
})();

export const MAILBOX = (() => {
  const { toWorld } = zoneFrame("contacto");
  const pos = toWorld(0, 4);
  return { position: pos, yaw: yawTo(pos, toWorld(0, -10)), finishLine: toWorld(0, -13) };
})();

export const GARAGE = (() => {
  const { toWorld } = zoneFrame("lab");
  const pos = toWorld(0, 6);
  return { position: pos, yaw: yawTo(pos, toWorld(0, -10)) };
})();

export const SKILLS_SIGN = (() => {
  const { toWorld } = zoneFrame("skills");
  const pos = toWorld(0, -11);
  return { position: pos, yaw: yawTo(pos, toWorld(0, -20)) };
})();

// ── Elementos interactivos ("Pulsa E") ─────────────────────────

export type InteractKind = "project" | "experience" | "milestone" | "timeline" | "skills" | "contact" | "lab";

export interface Interactable {
  id: string;
  kind: InteractKind;
  /** Zona a la que pertenece: dentro de su círculo, E abre el más cercano. */
  zone: ZoneId;
  refId?: string;
  label: string;
  /** Punto donde debe estar el coche (x, z) y radio de activación. */
  position: Vec2;
  radius: number;
}

export const INTERACTABLES: Interactable[] = [
  ...BILLBOARDS.map((b) => ({ id: `project:${b.project.id}`, kind: "project" as const, zone: "proyectos" as const, refId: b.project.id, label: b.project.title, position: ahead(b.position, b.yaw, 6), radius: 5 })),
  ...BUILDINGS.map((b) => ({ id: `experience:${b.job.id}`, kind: "experience" as const, zone: "experiencia" as const, refId: b.job.id, label: b.job.company, position: ahead(b.position, b.yaw, 7), radius: 5 })),
  ...MILESTONES.map((m, i) => ({ id: `milestone:${i}`, kind: "milestone" as const, zone: "trayectoria" as const, refId: String(i), label: `${m.milestone.year} · ${m.milestone.title}`, position: m.roadPoint, radius: 6 })),
  { id: "timeline", kind: "timeline", zone: "trayectoria", label: "Formación y trayectoria", position: ahead(TIMELINE_PODIUM.position, TIMELINE_PODIUM.yaw, 6), radius: 6 },
  { id: "skills", kind: "skills", zone: "skills", label: "Todas mis skills", position: ahead(SKILLS_SIGN.position, SKILLS_SIGN.yaw, 3), radius: 6 },
  { id: "contact", kind: "contact", zone: "contacto", label: "Contacto", position: ahead(MAILBOX.position, MAILBOX.yaw, 6), radius: 7 },
  { id: "lab", kind: "lab", zone: "lab", label: "Laboratorio", position: ahead(GARAGE.position, GARAGE.yaw, 8), radius: 7 },
];

export const interactableById = (id: string) => INTERACTABLES.find((i) => i.id === id) ?? null;
