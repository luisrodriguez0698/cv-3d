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
  /** Volante: -1 (derecha) … 1 (izquierda), ya suavizado. */
  steer: 0,
  /** Freno de mano echado (palanca del interior). */
  handbrake: false,
  /** Direccionales encendidas en este instante (para enviarlas a los demás jugadores). */
  blinkL: false,
  blinkR: false,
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
  /** Choque con otro jugador: el daño lo calcula lib/carHits (no la detección general). */
  mpHitUntil: 0,
  /** Hasta cuándo (performance.now) un choque no hace daño: tocó algo muy liviano (cubos del muro). */
  freeHitUntil: 0,
  /** Empujón pendiente que mandó otro jugador al chocarnos (m/s a sumar a la velocidad y rad/s de giro). */
  hitPush: { dvx: 0, dvz: 0, dw: 0 },
  /** Reparar ahí mismo en el siguiente fotograma (botón Reparar / tecla Y). */
  repairRequest: false,
  /** Velocidad de giro (rad/s, eje vertical): se manda a los demás para predecir el coche. */
  yawRate: 0,
  /** Intensidad del temblor de cámara (decae sola). */
  shake: 0,
  /** Colocación directa (pruebas con ?debug). */
  /** Sin daños (durante el recorrido guiado). */
  noDamage: false,
  /** Profundidad del agua bajo el coche (m, 0 = seco): frena y salpica. */
  water: 0,
  /** Barro en la carrocería (0 = limpio, 1 = cubierto). Se limpia con agua, lluvia o en el taller. */
  dirt: 0,
  /** Fracción de cristales hechos pedazos (0..1): el sonido de fuera entra más en la cabina. */
  glassBroken: 0,
  /** Lodo bajo las ruedas (0..1): poco agarre y mucha resistencia. */
  mud: 0,
  /** Hielo bajo las ruedas (0..1): el coche patina y se desliza. */
  ice: 0,
  /** Fuera del camino en el mundo de carreras (0..1): frena el coche. */
  offroad: 0,
  /** Carreras: dónde reaparecer (último checkpoint) y en cuánto tiempo tras destruirse (s). */
  respawnPoint: null as null | { position: [number, number, number]; yaw: number },
  respawnDelay: null as null | number,
  /** Protección al reaparecer (performance.now): sin choques con otros jugadores y parpadeando. */
  spawnGhostUntil: 0,
  /** Congelado (parrilla de salida y cuenta regresiva de una carrera en línea). */
  frozen: false,
  /** Colocar el coche (y repararlo) en el siguiente fotograma: parrilla de salida, etc. */
  placeRequest: null as null | { position: [number, number, number]; yaw: number; repair?: boolean },
  /** Golpe simulado (pruebas con ?debug): dirección hacia el obstáculo en ejes del coche. */
  debugImpact: null as null | { x: number; z: number; amount: number },
  debugPlace: null as null | { position: [number, number, number]; yaw: number; roll?: number },
};

export const MAX_HEALTH = 100;
