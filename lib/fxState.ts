import { Vector3 } from "three";

/** Destello de la última explosión: lo lee <ExplosionFlash>. */
export const flashState = { position: new Vector3(), intensity: 0 };

/** Golpe externo pendiente para el coche (lo consume <Car> en el siguiente paso). */
export const externalHit = { amount: 0, from: new Vector3() };

/** Contador de marcas de llanta (para pruebas automáticas con ?debug). */
export const skidDebug = { count: 0, drifting: 0 };
