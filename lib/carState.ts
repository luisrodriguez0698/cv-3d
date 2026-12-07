import { Quaternion, Vector3 } from "three";

/**
 * Estado del coche compartido entre sistemas 3D (cámara, sol, partículas) sin pasar por React.
 * Lo escribe <Car> en cada frame y lo leen los demás en su useFrame.
 */
export const carState = {
  position: new Vector3(0, 1, 0),
  quaternion: new Quaternion(),
  velocity: new Vector3(),
  /** Rumbo en radianes (0 = mirando a +Z). */
  yaw: 0,
  /** Velocidad longitudinal en m/s (negativa = marcha atrás). */
  speed: 0,
  grounded: true,
  drifting: false,
  /** Velocidad lateral (m/s): cuánto desliza el coche de lado. */
  slip: 0,
  braking: false,
  /** Posiciones mundiales de las ruedas traseras (para humo). */
  rearWheels: [new Vector3(), new Vector3()] as const,
  /** Posición mundial del motor (humo/fuego cuando está dañado). */
  engine: new Vector3(),

  // ── Daños ──
  health: 100,
  destroyed: false,
  /** Si el coche acaba de atravesar algo rompible, el golpe hace menos daño. */
  smashed: false,
  /** Hasta este instante (performance.now) los golpes cuentan como "blandos" (árboles): poco daño. */
  softHitUntil: 0,
  /** Intensidad del temblor de cámara (decae sola). */
  shake: 0,
  /** Colocación directa (pruebas con ?debug). */
  /** Sin daños (durante el recorrido guiado). */
  noDamage: false,
  /** Profundidad del agua bajo el coche (m, 0 = seco): frena y salpica. */
  water: 0,
  /** Barro en la carrocería (0 = limpio, 1 = cubierto). Se limpia con agua, lluvia o en el taller. */
  dirt: 0,
  debugPlace: null as null | { position: [number, number, number]; yaw: number; roll?: number },
};

export const MAX_HEALTH = 100;
