import type { Material, Mesh, Object3D } from "three";

/**
 * Aspecto "fantasma" (protección al reaparecer): el coche se sigue viendo completo, pero
 * semitransparente. Cambia los materiales del propio coche (cada coche tiene los suyos) y los
 * deja exactamente como estaban al quitarlo.
 */
type Saved = { transparent: boolean; opacity: number };
const saved = new Map<Material, Saved>();
const owners = new WeakMap<Object3D, Set<Material>>();

/** alpha 0..1 para ponerlo (se puede llamar cada fotograma para que pulse); null para quitarlo. */
export function setGhostLook(root: Object3D, alpha: number | null) {
  let mine = owners.get(root);
  if (alpha === null) {
    if (!mine) return;
    for (const mat of mine) {
      const s = saved.get(mat);
      if (!s) continue;
      mat.transparent = s.transparent;
      mat.opacity = s.opacity;
      mat.needsUpdate = true;
      saved.delete(mat);
    }
    owners.delete(root);
    return;
  }
  if (!mine) {
    mine = new Set();
    owners.set(root, mine);
    const set = mine;
    root.traverse((o) => {
      const m = (o as Mesh).material;
      if (!m) return;
      for (const mat of Array.isArray(m) ? m : [m]) {
        if (saved.has(mat)) continue;
        saved.set(mat, { transparent: mat.transparent, opacity: mat.opacity });
        mat.transparent = true;
        mat.needsUpdate = true;
        set.add(mat);
      }
    });
  }
  for (const mat of mine) mat.opacity = (saved.get(mat)?.opacity ?? 1) * alpha;
}
