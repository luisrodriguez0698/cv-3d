/**
 * Garaje: tipos de vehículo (cada uno se maneja distinto) y personalización (colores, rines,
 * stickers y accesorios). La configuración se guarda en el dispositivo y viaja a la sala como
 * un texto corto para que los demás vean tu camioneta tal cual.
 */

export type VehicleType = "clasica" | "pickup" | "overland" | "buggy";
export type RimStyle = "acero" | "radios" | "beadlock" | "cromo";
export type Sticker = "ninguno" | "franjas" | "llamas" | "rally" | "camuflaje";

export interface CarConfig {
  type: VehicleType;
  /** Color secundario (techo, parrilla, franjas). */
  accent: string;
  rim: RimStyle;
  rimColor: string;
  sticker: Sticker;
  /** Número de carreras (0 = sin número). */
  number: number;
  lightbar: boolean;
  snorkel: boolean;
  rack: boolean;
}

export const DEFAULT_CAR: CarConfig = { type: "clasica", accent: "#f4eee2", rim: "acero", rimColor: "#efe9dc", sticker: "ninguno", number: 0, lightbar: true, snorkel: true, rack: true };

/** Ajustes de manejo por vehículo (se aplican sobre los de la 4x4 clásica). */
export interface TuningOverrides {
  chassisMass?: number;
  engineForce?: number;
  maxSpeed?: number;
  maxSteer?: number;
  frictionSlip?: number;
  suspensionStiffness?: number;
  maxTravel?: number;
  airSpinRate?: number;
}

export interface VehicleInfo {
  name: string;
  emoji: string;
  desc: string;
  /** 1..5 para las barras del garaje. */
  stats: { velocidad: number; aceleracion: number; agarre: number; todoterreno: number };
  tuning: TuningOverrides;
}

export const VEHICLES: Record<VehicleType, VehicleInfo> = {
  clasica: {
    name: "Clásica 4x4",
    emoji: "🚙",
    desc: "Equilibrada: sube de todo y aguanta golpes.",
    stats: { velocidad: 3, aceleracion: 3, agarre: 3, todoterreno: 4 },
    tuning: {},
  },
  pickup: {
    name: "Pickup Dunera",
    emoji: "🛻",
    desc: "Más motor y más peso: vuela en las dunas y cae firme.",
    stats: { velocidad: 4, aceleracion: 4, agarre: 3, todoterreno: 3 },
    tuning: { chassisMass: 175, engineForce: 2150, maxSpeed: 33, frictionSlip: 3.4, suspensionStiffness: 36, maxTravel: 0.5 },
  },
  overland: {
    name: "Overlander",
    emoji: "🏕️",
    desc: "Pesada y lenta, pero en 4L no hay cuesta que la pare.",
    stats: { velocidad: 2, aceleracion: 2, agarre: 5, todoterreno: 5 },
    tuning: { chassisMass: 185, engineForce: 1850, maxSpeed: 26, frictionSlip: 4.2, suspensionStiffness: 44 },
  },
  buggy: {
    name: "Buggy UTV",
    emoji: "🏎️",
    desc: "Ligero y nervioso: acelera como bala y gira en un pañuelo.",
    stats: { velocidad: 5, aceleracion: 5, agarre: 3, todoterreno: 3 },
    tuning: { chassisMass: 115, engineForce: 1700, maxSpeed: 35, maxSteer: 0.62, frictionSlip: 3.8, suspensionStiffness: 34, maxTravel: 0.55, airSpinRate: 6.4 },
  },
};

/**
 * Carreras: categoría única y equilibrada. Todos tienen casi la misma punta y potencia por peso;
 * solo cambia un poco el carácter (ninguno saca ventaja clara).
 */
export const RACE_TUNING: Record<VehicleType, TuningOverrides> = {
  clasica: { engineForce: 1950, maxSpeed: 31, frictionSlip: 3.8 },
  pickup: { chassisMass: 165, engineForce: 2080, maxSpeed: 31.5, frictionSlip: 3.6, suspensionStiffness: 37, maxTravel: 0.5 },
  overland: { chassisMass: 165, engineForce: 2020, maxSpeed: 30.5, frictionSlip: 4.2, suspensionStiffness: 42 },
  buggy: { chassisMass: 135, engineForce: 1800, maxSpeed: 31.5, maxSteer: 0.58, frictionSlip: 3.6, maxTravel: 0.52, airSpinRate: 6 },
};
export const RACE_STATS: Record<VehicleType, VehicleInfo["stats"] & { note: string }> = {
  clasica: { velocidad: 4, aceleracion: 3, agarre: 4, todoterreno: 4, note: "Equilibrada" },
  pickup: { velocidad: 4, aceleracion: 4, agarre: 3, todoterreno: 3, note: "Rápida en recta, derrapa más" },
  overland: { velocidad: 3, aceleracion: 3, agarre: 5, todoterreno: 5, note: "Se pega en las curvas" },
  buggy: { velocidad: 4, aceleracion: 4, agarre: 3, todoterreno: 4, note: "Ágil, gira cerrado" },
};
export const VEHICLE_TYPES = Object.keys(VEHICLES) as VehicleType[];

export const RIMS: Record<RimStyle, string> = { acero: "Acero", radios: "Radios", beadlock: "Beadlock", cromo: "Cromo" };
export const STICKERS: Record<Sticker, string> = { ninguno: "Ninguno", franjas: "Franjas", llamas: "Llamas", rally: "Rally", camuflaje: "Camuflaje" };
export const ACCENTS = ["#f4eee2", "#2c2a2e", "#ffb020", "#e8573f", "#22c38e", "#4f8cff", "#c0c4cc"];
export const RIM_COLORS = ["#efe9dc", "#2c2a2e", "#c0c4cc", "#ffb020", "#e8573f", "#22c38e", "#4f8cff"];

const TYPES = Object.keys(VEHICLES) as VehicleType[];
const RIM_KEYS = Object.keys(RIMS) as RimStyle[];
const STICKER_KEYS = Object.keys(STICKERS) as Sticker[];
const hex = (c: string) => c.replace("#", "").toLowerCase();
const isHex = (s: string | undefined) => !!s && /^[0-9a-fA-F]{6}$/.test(s);

/** Texto corto para la sala: "1;pickup;f4eee2;radios;2c2a2e;llamas;7;101". */
export function encodeCar(c: CarConfig) {
  return ["1", c.type, hex(c.accent), c.rim, hex(c.rimColor), c.sticker, String(c.number), `${+c.lightbar}${+c.snorkel}${+c.rack}`].join(";");
}

export function decodeCar(s: string | undefined | null): CarConfig {
  const p = (s ?? "").split(";");
  if (p[0] !== "1") return { ...DEFAULT_CAR };
  const flags = p[7] ?? "111";
  return {
    type: TYPES.includes(p[1] as VehicleType) ? (p[1] as VehicleType) : DEFAULT_CAR.type,
    accent: isHex(p[2]) ? `#${p[2]}` : DEFAULT_CAR.accent,
    rim: RIM_KEYS.includes(p[3] as RimStyle) ? (p[3] as RimStyle) : DEFAULT_CAR.rim,
    rimColor: isHex(p[4]) ? `#${p[4]}` : DEFAULT_CAR.rimColor,
    sticker: STICKER_KEYS.includes(p[5] as Sticker) ? (p[5] as Sticker) : DEFAULT_CAR.sticker,
    number: Math.max(0, Math.min(99, Number(p[6]) || 0)),
    lightbar: flags[0] !== "0",
    snorkel: flags[1] !== "0",
    rack: flags[2] !== "0",
  };
}
