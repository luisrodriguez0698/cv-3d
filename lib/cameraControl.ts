import { Object3D } from "three";

/**
 * Control manual de la cámara (estilo GTA): el jugador la orbita con el ratón o el dedo
 * y, al conducir, vuelve sola detrás del coche poco después de soltarla.
 */
export const cameraControl = {
  /** Giro extra alrededor del coche (rad), relativo a "detrás del coche". */
  yawOffset: 0,
  /** Elevación extra (rad): positivo = más alta, mirando más hacia abajo. */
  pitchOffset: 0,
  /** Multiplicador de distancia (rueda del ratón / pellizco). */
  zoom: 1,
  dragging: false,
  /** performance.now() de la última interacción. */
  lastInput: -Infinity,
  /** Recentrado inmediato pedido (tecla C). */
  recenterNow: false,
  /** Avance de la intro de cámara (0..1), por frames (no se salta si el primer frame tarda). */
  introT: 0,
  /** Persecución (detrás) o desde el asiento del conductor (tecla V). */
  mode: "chase" as "chase" | "cockpit",
  /** Cámara de dron (al terminar una carrera): vuela alrededor de un coche. null = el propio. */
  drone: { active: false, target: null as string | null },
};

/** Cambia entre la cámara de persecución y la del asiento del conductor. */
export function toggleCockpit() {
  cameraControl.mode = cameraControl.mode === "chase" ? "cockpit" : "chase";
  cameraControl.recenterNow = true;
}

/** Límites más amplios en el modo foto. */
export const PHOTO_LIMITS = { pitchMin: -0.45, pitchMax: 1.3, zoomMin: 0.3, zoomMax: 4.5 };

/** Modo foto: lente (fov) y captura pendiente. */
export const photo = { fov: 55, capture: false };

/** Duración de la intro tipo dron (s). */
export const INTRO_DURATION = 7.5;

export const CAMERA_LIMITS = {
  pitchMin: -0.32,
  pitchMax: 0.85,
  zoomMin: 0.55,
  zoomMax: 1.9,
  /** Segundos tras soltar antes de recentrar al conducir. */
  recenterDelay: 1.5,
};

export function recenterCamera() {
  cameraControl.recenterNow = true;
}

/** Punto de vista del conductor (lo coloca CarInterior dentro de la carrocería; lo usa la cámara). */
export const cockpitAnchor = new Object3D();
