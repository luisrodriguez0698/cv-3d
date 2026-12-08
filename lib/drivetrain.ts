/**
 * Tren motriz: caja de 5 velocidades (automática o estándar), reductora 4L y curva de par.
 * Estado mutable fuera de React: lo escribe el paso de física del coche y lo leen el tablero y el audio.
 */

export type DriveMode = "2H" | "4H" | "4L";
export type Transmission = "auto" | "manual";

/** Velocidad (m/s) a la que cada marcha llega al corte de inyección (gama alta). */
export const GEAR_TOP = [0, 8, 14, 20, 26, 31.5];
/** Multiplicador de fuerza en la rueda por marcha (relación de la caja). */
export const GEAR_FORCE = [0, 1.5, 1.25, 1.05, 0.9, 0.78];
/** Marcha atrás: velocidad máxima (m/s). */
export const REVERSE_TOP = 9;
/** Reductora (4L): las marchas son ≈2.3 veces más cortas y empujan más. */
export const LOW_RANGE = { speed: 2.3, force: 1.8 };
export const MAX_GEAR = 5;
/** Ralentí (rpm normalizadas; 1 = corte ≈ 7000 rpm). */
export const IDLE = 0.16;
/**
 * Embrague automático: al arrancar deja patinar hasta estas rpm. En 1ª sale con fuerza;
 * en marchas largas el motor se "ahoga" (sale muy despacio, tironeando).
 */
const CLUTCH_FLOOR = [0, 0.35, 0.22, 0.1, 0.06, 0.04];
/** Tiempo sin tracción durante un cambio (s). */
export const SHIFT_TIME = 0.22;

export const drivetrain = {
  /** -1 = reversa, 1..5. */
  gear: 1,
  /** Revoluciones del motor (0..1), para el tacómetro y el sonido. */
  rpm: 0,
  /** El motor va ahogado (marcha demasiado larga para la velocidad). */
  lug: false,
  /** performance.now() hasta el que dura el cambio en curso. */
  shiftUntil: 0,
};

/** Par del motor (0..1) según las rpm: poco abajo, máximo a media carga, cae al final. */
export function torqueAt(rpm: number) {
  return rpm < 0.35 ? 0.12 + (0.88 * rpm) / 0.35 : Math.max(0.6, 1 - (0.35 * (rpm - 0.35)) / 0.65);
}

/** Velocidad de corte de la marcha `gear` con el modo de tracción actual. */
export function gearTop(gear: number, mode: DriveMode) {
  const low = mode === "4L" ? LOW_RANGE.speed : 1;
  return (gear < 0 ? REVERSE_TOP : GEAR_TOP[gear]!) / low;
}

/** Rpm reales del motor por la velocidad de las ruedas en la marcha `gear`. */
export function wheelRpm(speed: number, gear: number, mode: DriveMode) {
  return Math.abs(speed) / gearTop(gear, mode);
}

/** Rpm efectivas para el par (con el embrague patinando al arrancar). */
export function clutchRpm(rpm: number, gear: number) {
  return Math.max(rpm, CLUTCH_FLOOR[gear < 0 ? 1 : gear]!);
}

/** Cambia de marcha (con el pequeño corte de tracción del cambio). */
export function setGear(gear: number) {
  if (gear === drivetrain.gear) return;
  drivetrain.gear = gear;
  drivetrain.shiftUntil = performance.now() + SHIFT_TIME * 1000;
}

/** Texto de la marcha para el tablero. */
export function gearLabel(transmission: Transmission, engineOn: boolean) {
  if (!engineOn) return "P";
  if (drivetrain.gear < 0) return "R";
  return transmission === "auto" ? `D${drivetrain.gear}` : String(drivetrain.gear);
}
