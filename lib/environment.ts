import { Color, Vector3 } from "three";

/** 0 = día, 1 = atardecer, 2 = noche. Los valores intermedios mezclan dos ambientes. */
export type TimeOfDay = 0 | 1 | 2;
export const TIME_LABEL: Record<TimeOfDay, { label: string; icon: string }> = {
  0: { label: "Día", icon: "☀️" },
  1: { label: "Atardecer", icon: "🌅" },
  2: { label: "Noche", icon: "🌙" },
};

interface Preset {
  skyTop: string;
  skyMiddle: string;
  skyHorizon: string;
  fog: string;
  fogNear: number;
  fogFar: number;
  sunColor: string;
  sunIntensity: number;
  sunDir: [number, number, number];
  halo: string;
  disc: string;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  envIntensity: number;
  stars: number;
}

export const PRESETS: [Preset, Preset, Preset] = [
  {
    // Día: cielo azul, sol alto, sombras cortas.
    skyTop: "#3f86e6",
    skyMiddle: "#8ec2f5",
    skyHorizon: "#dcecff",
    fog: "#cfe3f7",
    fogNear: 130,
    fogFar: 460,
    sunColor: "#fff8ee",
    sunIntensity: 3.2,
    sunDir: [-0.35, 0.85, -0.4],
    halo: "#fff4d8",
    disc: "#fffdf0",
    hemiSky: "#e8f4ff",
    hemiGround: "#6a9a55",
    hemiIntensity: 1.0,
    envIntensity: 0.7,
    stars: 0,
  },
  {
    // Atardecer: tarde dorada (el ambiente original).
    skyTop: "#4f86e8",
    skyMiddle: "#ffb59a",
    skyHorizon: "#ffe2bd",
    fog: "#ffd9b8",
    fogNear: 110,
    fogFar: 420,
    sunColor: "#fff1dc",
    sunIntensity: 2.8,
    sunDir: [-0.55, 0.42, -0.72],
    halo: "#ffbf73",
    disc: "#fff0d0",
    hemiSky: "#ffe6cc",
    hemiGround: "#6a9a55",
    hemiIntensity: 0.9,
    envIntensity: 0.6,
    stars: 0,
  },
  {
    // Noche: luna azulada, estrellas y niebla oscura.
    skyTop: "#02040f",
    skyMiddle: "#0b1435",
    skyHorizon: "#1c2754",
    fog: "#121a3b",
    fogNear: 70,
    fogFar: 330,
    sunColor: "#9fb6ff",
    sunIntensity: 0.6,
    sunDir: [0.45, 0.62, 0.55],
    halo: "#5c74c9",
    disc: "#e8eeff",
    hemiSky: "#3a4a80",
    hemiGround: "#16202e",
    hemiIntensity: 0.38,
    envIntensity: 0.14,
    stars: 1,
  },
];

/** Estado continuo del ambiente (lo anima <DayNight> y lo leen otros sistemas). */
export const envState = {
  /** 0..2, se acerca suavemente al objetivo elegido. */
  t: 1,
  /** 0 = sin noche, 1 = noche cerrada. */
  night: 0,
  /** 0 = seco, 1 = lluvia intensa (transición suave). */
  rain: 0,
};

const _a = new Color();
const _b = new Color();

/** Mezcla el ambiente para un t continuo (0..2). */
export function sampleEnv(t: number) {
  const i = Math.min(1, Math.floor(t));
  const f = t - i;
  const A = PRESETS[i]!;
  const B = PRESETS[(i + 1) as 1 | 2]!;
  const col = (k: keyof Preset, out: Color) => out.copy(_a.set(A[k] as string)).lerp(_b.set(B[k] as string), f);
  const num = (k: keyof Preset) => (A[k] as number) + ((B[k] as number) - (A[k] as number)) * f;
  const dir = new Vector3(...A.sunDir).lerp(new Vector3(...B.sunDir), f).normalize();
  return { col, num, dir };
}
