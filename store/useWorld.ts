import { create } from "zustand";
import type { Object3D } from "three";

/** Pieza suelta con física: trozos del coche, árboles y farolas derribados. */
export interface DebrisItem {
  id: number;
  object: Object3D;
  position: [number, number, number];
  quaternion: [number, number, number, number];
  linvel: [number, number, number];
  angvel: [number, number, number];
  mass: number;
  /** Tiempo de vida en segundos (0 = permanente hasta recargar). */
  ttl: number;
  /** "cuboid" para piezas planas, "hull" para formas irregulares. */
  collider: "cuboid" | "hull";
}

interface WorldState {
  brokenTrees: ReadonlySet<number>;
  brokenLamps: ReadonlySet<number>;
  explodedBarrels: ReadonlySet<number>;
  /** Skills que el jugador ya ha hecho volar (para el contador del HUD). */
  discoveredSkills: ReadonlySet<string>;
  debris: DebrisItem[];
  /** Se incrementa al reiniciar el mundo para regenerar los objetos dinámicos. */
  resetKey: number;

  breakTree: (i: number) => boolean;
  breakLamp: (i: number) => boolean;
  explodeBarrel: (i: number) => boolean;
  discoverSkill: (name: string) => void;
  addDebris: (item: Omit<DebrisItem, "id">) => void;
  removeDebris: (id: number) => void;
  resetWorld: () => void;
}

const MAX_DEBRIS = 70;
let nextId = 1;

export const useWorld = create<WorldState>()((set, get) => ({
  brokenTrees: new Set(),
  brokenLamps: new Set(),
  explodedBarrels: new Set(),
  discoveredSkills: new Set(),
  debris: [],
  resetKey: 0,

  breakTree: (i) => {
    if (get().brokenTrees.has(i)) return false;
    set((s) => ({ brokenTrees: new Set(s.brokenTrees).add(i) }));
    return true;
  },
  breakLamp: (i) => {
    if (get().brokenLamps.has(i)) return false;
    set((s) => ({ brokenLamps: new Set(s.brokenLamps).add(i) }));
    return true;
  },
  explodeBarrel: (i) => {
    if (get().explodedBarrels.has(i)) return false;
    set((s) => ({ explodedBarrels: new Set(s.explodedBarrels).add(i) }));
    return true;
  },
  discoverSkill: (name) => {
    if (get().discoveredSkills.has(name)) return;
    set((s) => ({ discoveredSkills: new Set(s.discoveredSkills).add(name) }));
  },
  addDebris: (item) =>
    set((s) => {
      const list = [...s.debris, { ...item, id: nextId++ }];
      // Limitar piezas sueltas para mantener el rendimiento.
      if (list.length <= MAX_DEBRIS) return { debris: list };
      // Al superar el límite se retiran primero las piezas temporales más antiguas.
      const idx = list.findIndex((d) => d.ttl > 0);
      list.splice(idx >= 0 ? idx : 0, 1);
      return { debris: list };
    }),
  removeDebris: (id) => set((s) => ({ debris: s.debris.filter((d) => d.id !== id) })),
  resetWorld: () => set((s) => ({ brokenTrees: new Set(), brokenLamps: new Set(), explodedBarrels: new Set(), debris: [], resetKey: s.resetKey + 1 })),
}));
