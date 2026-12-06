import { PLAZA_RADIUS, RING_RADIUS, type Zone } from "./world";

type P = [number, number];

/** Ruta actual del GPS (la calcula la escena 3D y la dibujan el suelo y el minimapa). */
export const routeState = { points: [] as P[], active: false, color: "#3fa9ff" };

const polar = (a: number, r: number): P => [Math.cos(a) * r, Math.sin(a) * r];

function length(pts: P[]) {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
  return d;
}

/**
 * Ruta por la red de carreteras hacia una zona: dos opciones y se queda con la más corta.
 *  - Por la plaza: carretera radial actual → plaza → carretera radial de la zona.
 *  - Por la carretera circular: salir a la circular → recorrer el arco → entrar a la zona.
 */
export function computeRoute(x: number, z: number, zone: Zone): P[] {
  const r = Math.hypot(x, z);
  const ac = Math.atan2(z, x);
  const az = Math.atan2(zone.position[1], zone.position[0]);
  const end: P = [zone.position[0], zone.position[1]];

  // Por la plaza.
  const viaPlaza: P[] = [[x, z]];
  if (r > PLAZA_RADIUS) viaPlaza.push(polar(ac, PLAZA_RADIUS - 2));
  viaPlaza.push(polar(az, PLAZA_RADIUS - 2), polar(az, RING_RADIUS), end);

  // Por la circular (arco en el sentido más corto).
  let da = az - ac;
  while (da > Math.PI) da -= Math.PI * 2;
  while (da < -Math.PI) da += Math.PI * 2;
  const viaRing: P[] = [[x, z]];
  const steps = Math.max(1, Math.ceil(Math.abs(da) / 0.1));
  for (let i = 0; i <= steps; i++) viaRing.push(polar(ac + (da * i) / steps, RING_RADIUS));
  viaRing.push(end);

  return length(viaPlaza) < length(viaRing) ? viaPlaza : viaRing;
}

/** Remuestrea la ruta cada `step` metros (para seguir el relieve), hasta `max` metros. */
export function densify(pts: P[], step: number, max: number): P[] {
  const out: P[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]!;
    const [bx, bz] = pts[i]!;
    const seg = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(seg / step));
    for (let j = i === 1 ? 0 : 1; j <= n; j++) {
      out.push([ax + ((bx - ax) * j) / n, az + ((bz - az) * j) / n]);
      if (j > 0) total += seg / n;
      if (total >= max) return out;
    }
  }
  return out;
}
