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
};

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
