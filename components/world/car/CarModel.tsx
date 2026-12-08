"use client";

import { forwardRef, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import { BoxGeometry, CanvasTexture, DoubleSide, CylinderGeometry, SRGBColorSpace, Group, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, Quaternion, TorusGeometry, Vector3, type WebGLProgramParametersWithUniforms } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { carState } from "@/lib/carState";
import { mirrors } from "./mirrors";
import { DEFAULT_CAR, type CarConfig, type RimStyle } from "@/lib/garage";

/** Llantas todoterreno con tacos. */
export const WHEEL_RADIUS = 0.48;
export const WHEEL_WIDTH = 0.4;
/** Ejes (z) de las ruedas: la carrocería tiene un paso de rueda recortado en cada una. */
export const WHEEL_Z = { front: 1.35, rear: -1.3 };
/** Mitad del ancho del núcleo de la carrocería (las llantas quedan justo por fuera). */
const CORE_HALF = 0.74;
const BODY_HALF = 0.95;
/** Paso de rueda: altura del techo del hueco y media longitud. */
const ARCH_TOP = 0.5;
const ARCH_HALF = WHEEL_RADIUS + 0.12;
export const PAINT_COLOR = "#e8573f";

/**
 * Barro: uniforms compartidos por los materiales del coche. `uDirt` (0..1) lo actualiza Car
 * desde carState.dirt y `uCarInv` es la inversa de la matriz del chasis (para saber la altura
 * de cada punto respecto al coche: el barro sube desde abajo).
 */
export const mudUniforms = { uDirt: { value: 0 }, uCarInv: { value: new Matrix4() } };

function withMud<T extends MeshStandardMaterial>(m: T, enabled = true): T {
  if (!enabled) return m;
  m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uDirt = mudUniforms.uDirt;
    shader.uniforms.uCarInv = mudUniforms.uCarInv;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform mat4 uCarInv;\nvarying vec3 vCarPos;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvCarPos = (uCarInv * modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
         uniform float uDirt;
         varying vec3 vCarPos;
         float mudHash(vec3 p) { return fract(sin(dot(p, vec3(17.1, 113.7, 61.3))) * 43758.5453); }
         float mudNoise(vec3 p) {
           vec3 i = floor(p), f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           return mix(mix(mix(mudHash(i), mudHash(i + vec3(1,0,0)), f.x), mix(mudHash(i + vec3(0,1,0)), mudHash(i + vec3(1,1,0)), f.x), f.y),
                      mix(mix(mudHash(i + vec3(0,0,1)), mudHash(i + vec3(1,0,1)), f.x), mix(mudHash(i + vec3(0,1,1)), mudHash(i + vec3(1,1,1)), f.x), f.y), f.z);
         }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
         float mudN = mudNoise(vCarPos * 2.6) * 0.65 + mudNoise(vCarPos * 7.0) * 0.35;
         // Sube desde los bajos: con uDirt = 1 cubre hasta las ventanas, con salpicaduras sueltas.
         float mudLine = mix(-0.35, 1.0, uDirt);
         float mudMask = smoothstep(mudLine, mudLine - 0.3, vCarPos.y + (mudN - 0.5) * 0.9);
         mudMask = max(mudMask, step(1.0 - uDirt * 0.14, mudNoise(vCarPos * 5.0 + 3.1)) * uDirt);
         mudMask *= step(0.01, uDirt);
         vec3 mudCol = mix(vec3(0.36, 0.26, 0.16), vec3(0.5, 0.38, 0.24), mudN);
         diffuseColor.rgb = mix(diffuseColor.rgb, mudCol, mudMask * 0.92);`,
      )
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.97, mudMask);")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - mudMask;");
  };
  m.customProgramCacheKey = () => "mud";
  return m;
}

/** Materiales del coche: compartidos para que el coche tenga pocas draw calls. */
export function useCarMaterials(color = PAINT_COLOR, mud = true) {
  return useMemo(
    () => buildCarMaterials(color, mud),
    [color, mud],
  );
}

/** Materiales del coche; `mud` = false para los coches de otros jugadores (el lodo es del coche propio). */
export function buildCarMaterials(color = PAINT_COLOR, mud = true) {
  const withMudOpt = <T extends MeshStandardMaterial>(x: T) => withMud(x, mud);
  return ({
      // Pintura satinada de 4x4 clásica (menos "deportiva" que el barniz brillante).
      paint: withMudOpt(new MeshPhysicalMaterial({ color, roughness: 0.52, metalness: 0.08, clearcoat: 0.35, clearcoatRoughness: 0.4 })),
      accent: withMudOpt(new MeshPhysicalMaterial({ color: "#f4eee2", roughness: 0.5, clearcoat: 0.3 })),
      // Cristal transparente (se ve el interior). Sin depthWrite para no tapar lo que hay detrás.
      glass: new MeshPhysicalMaterial({ color: GLASS_COLOR, roughness: 0.05, metalness: 0.2, clearcoat: 1, transparent: true, opacity: 0.22, depthWrite: false }),
      // Cristal estrellado: grietas blancas sobre el tinte.
      glassCracked: new MeshStandardMaterial({ map: crackTexture(), roughness: 0.2, metalness: 0.1, transparent: true, depthWrite: false }),
      trim: withMudOpt(new MeshStandardMaterial({ color: "#26232b", roughness: 0.8, metalness: 0.1 })),
      steel: withMudOpt(new MeshStandardMaterial({ color: "#4a4852", roughness: 0.45, metalness: 0.7 })),
      chrome: new MeshStandardMaterial({ color: "#d4d7dd", roughness: 0.22, metalness: 0.9 }),
      tire: withMudOpt(new MeshStandardMaterial({ color: "#1c1b20", roughness: 0.95, flatShading: true })),
      rim: withMudOpt(new MeshStandardMaterial({ color: "#efe9dc", roughness: 0.45, metalness: 0.3 })),
      red: withMudOpt(new MeshStandardMaterial({ color: "#d42a2a", roughness: 0.5 })),
      // Direccionales: un material por lado (+X es la izquierda del conductor) para que parpadeen.
      // Ámbar saturado: con más intensidad el color se "quemaba" a amarillo casi blanco.
      blinkL: new MeshStandardMaterial({ color: "#7a4a10", emissive: "#ff8000", emissiveIntensity: 0.25, toneMapped: false }),
      blinkR: new MeshStandardMaterial({ color: "#7a4a10", emissive: "#ff8000", emissiveIntensity: 0.25, toneMapped: false }),
      reverse: new MeshStandardMaterial({ color: "#f4f4f4", emissive: "#ffffff", emissiveIntensity: 0, toneMapped: false }),
      canvas: new MeshStandardMaterial({ color: "#c7a26c", roughness: 0.95 }),
      olive: new MeshStandardMaterial({ color: "#56703f", roughness: 0.7 }),
      tarp: new MeshStandardMaterial({ color: "#e88a3a", roughness: 0.9 }),
      headlight: new MeshStandardMaterial({ color: "#fffbe8", emissive: "#fff2c4", emissiveIntensity: 4, toneMapped: false }),
      taillight: new MeshStandardMaterial({ color: "#ff2d3d", emissive: "#ff1a2e", emissiveIntensity: 1.5, toneMapped: false }),
      // Interior: forro, tapicería y plásticos.
      fabric: new MeshStandardMaterial({ color: "#6b655c", roughness: 0.95 }),
      seat: new MeshStandardMaterial({ color: "#4a3b2e", roughness: 0.85 }),
      dash: new MeshStandardMaterial({ color: "#2c2a2e", roughness: 0.75 }),
    });
}

export type CarMaterials = ReturnType<typeof buildCarMaterials>;

export const GLASS_COLOR = "#5d7e99";

/** Textura de cristal estrellado: tinte translúcido con grietas radiales y anillos. */
let crackTex: CanvasTexture | null = null;
function crackTexture() {
  if (crackTex) return crackTex;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "rgba(110,140,165,0.42)";
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = "rgba(255,255,255,0.85)";
  g.lineCap = "round";
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const cx = 150;
  const cy = 110;
  // Grietas radiales quebradas desde el punto de impacto.
  for (let i = 0; i < 16; i++) {
    let a = (i / 16) * Math.PI * 2 + rnd() * 0.3;
    let x = cx;
    let y = cy;
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 7; k++) {
      a += (rnd() - 0.5) * 0.5;
      const step = 14 + rnd() * 26;
      x += Math.cos(a) * step;
      y += Math.sin(a) * step;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  // Anillos concéntricos irregulares.
  for (const r of [12, 30, 55]) {
    g.lineWidth = 1;
    g.beginPath();
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const rr = r * (0.8 + rnd() * 0.4);
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.stroke();
  }
  g.fillStyle = "rgba(255,255,255,0.7)";
  g.beginPath();
  g.arc(cx, cy, 5, 0, Math.PI * 2);
  g.fill();
  crackTex = new CanvasTexture(c);
  crackTex.colorSpace = SRGBColorSpace;
  return crackTex;
}

/** Piezas que pueden soltarse o romperse, y la zona del coche que las afecta. */
export type PartName =
  | "bumperFront"
  | "bumperRear"
  | "hood"
  | "spoiler" // en el todoterreno: llanta de refacción trasera
  | "mirrorL"
  | "mirrorR"
  | "headlightL"
  | "headlightR"
  | "taillightL"
  | "taillightR";

export type Region = "front" | "rear" | "left" | "right";

export const PARTS: Record<PartName, { region: Region; threshold: number; detach: boolean; mass: number }> = {
  headlightL: { region: "front", threshold: 10, detach: false, mass: 1 },
  headlightR: { region: "front", threshold: 10, detach: false, mass: 1 },
  bumperFront: { region: "front", threshold: 26, detach: true, mass: 14 },
  hood: { region: "front", threshold: 55, detach: true, mass: 12 },
  taillightL: { region: "rear", threshold: 10, detach: false, mass: 1 },
  taillightR: { region: "rear", threshold: 10, detach: false, mass: 1 },
  bumperRear: { region: "rear", threshold: 24, detach: true, mass: 10 },
  spoiler: { region: "rear", threshold: 32, detach: true, mass: 14 },
  mirrorL: { region: "left", threshold: 8, detach: true, mass: 1 },
  mirrorR: { region: "right", threshold: 8, detach: true, mass: 1 },
};

export type PartRefs = Partial<Record<PartName, Object3D | null>>;
/** Cristales por zona del coche (se estrellan y se rompen con los golpes en esa zona). */
export type GlassRefs = Record<Region, Mesh[]>;
/** Daño acumulado en la zona a partir del cual el cristal se estrella / se rompe. */
export const GLASS_DAMAGE = { crack: 12, shatter: 30 };
/** Mallas que se abollan al chocar. */
export type DentRefs = Mesh[];

interface CarBodyProps {
  m: CarMaterials;
  parts: PartRefs;
  dents: DentRefs;
  glass: GlassRefs;
  /** Espejo lateral que refleja de verdad (solo el coche propio: la cámara del espejo es única). */
  mirror?: boolean;
  /** Tipo de vehículo y accesorios (garaje). */
  cfg?: CarConfig;
}

// Geometrías compartidas de accesorios.
const lampGeo = new CylinderGeometry(0.16, 0.16, 0.06, 18).rotateX(Math.PI / 2);
const bezelGeo = new TorusGeometry(0.17, 0.035, 6, 18);
const auxLampGeo = new CylinderGeometry(0.1, 0.1, 0.1, 12).rotateX(Math.PI / 2);
const spareTireGeo = new CylinderGeometry(0.42, 0.42, 0.28, 16).rotateX(Math.PI / 2);
const spareRimGeo = new CylinderGeometry(0.23, 0.23, 0.3, 10).rotateX(Math.PI / 2);
const hookGeo = new TorusGeometry(0.07, 0.025, 6, 10);
const tubeGeo = (len: number, r = 0.035) => new CylinderGeometry(r, r, len, 6);

// Ventanas laterales: [z del centro, largo]
const SIDE_WINDOWS: [number, number][] = [
  [0.33, 0.6], // ventana de puerta
  [-1.0, 1.6], // ventana trasera larga (hasta el final de la cabina)
];

/** Cabina: del parabrisas (z 0.7) hasta la parte trasera de la carrocería (z -1.98). */
const CABIN_LEN = 2.68;
export const CABIN_Z = 0.7 - CABIN_LEN / 2;

/**
 * Todoterreno clásico low-poly (genérico, sin marca). El frente apunta a +Z y el origen
 * está en la base de la carrocería; las llantas quedan metidas en las salpicaderas.
 * Carrocería cuadrada, techo blanco, faros redondos, cabrestante, portaequipajes con carga,
 * snorkel, antena con banderín y llanta de refacción en la puerta trasera.
 */
export function CarBody({ m, parts, dents, glass, mirror = true, cfg = DEFAULT_CAR }: CarBodyProps) {
  const type = cfg.type;
  const hardTop = type === "clasica" || type === "overland";
  const hasRack = (cfg.rack && hardTop) || type === "overland";
  // Pickup: cabina corta (hasta z -0.6) y caja detrás.
  const cabLen = type === "pickup" ? 1.3 : CABIN_LEN;
  const cabZ = 0.7 - cabLen / 2;
  const sideWindows: [number, number][] = type === "pickup" ? [[0.33, 0.6], [-0.3, 0.5]] : SIDE_WINDOWS;
  const part = (name: PartName) => (el: Object3D | null) => void (parts[name] = el);
  const dent = (el: Mesh | null) => {
    if (el && !dents.includes(el)) dents.push(el);
  };
  const pane = (region: Region) => (el: Mesh | null) => {
    if (el && !glass[region].includes(el)) glass[region].push(el);
  };
  const tubes = useMemo(() => ({ side: tubeGeo(2.3), cross: tubeGeo(1.66), post: tubeGeo(0.16), snorkel: tubeGeo(0.95, 0.06) }), []);

  return (
    <group>
      {/* ── Carrocería ── */}
      {/* Caja principal con pasos de rueda recortados (las llantas entran en la carrocería sin atravesarla) */}
      {/* Núcleo (entre las llantas) y franja superior de lado a lado (abollables) */}
      <RoundedBox ref={dent} args={[CORE_HALF * 2, 0.72, 4.0]} radius={0.08} smoothness={2} position={[0, 0.38, 0]} material={m.paint} castShadow receiveShadow />
      <RoundedBox ref={dent} args={[BODY_HALF * 2, 0.74 - ARCH_TOP + 0.02, 4.0]} radius={0.06} smoothness={2} position={[0, (0.74 + ARCH_TOP) / 2 - 0.01, 0]} material={m.paint} castShadow />
      {/* Laterales bajos entre los pasos de rueda y en las esquinas */}
      {[-1, 1].flatMap((sx) =>
        (
          [
            [WHEEL_Z.rear + ARCH_HALF, WHEEL_Z.front - ARCH_HALF],
            [WHEEL_Z.front + ARCH_HALF, 2.0],
            [-2.0, WHEEL_Z.rear - ARCH_HALF],
          ] as const
        ).map(([z0, z1]) => (
          <mesh key={`${sx}${z0}`} position={[sx * (CORE_HALF + BODY_HALF) / 2, (ARCH_TOP + 0.02) / 2, (z0 + z1) / 2]} material={m.paint} castShadow>
            <boxGeometry args={[BODY_HALF - CORE_HALF, ARCH_TOP - 0.02, z1 - z0]} />
          </mesh>
        )),
      )}
      {/* Interior oscuro de los pasos de rueda */}
      {[-1, 1].flatMap((sx) =>
        [WHEEL_Z.front, WHEEL_Z.rear].map((z) => (
          <group key={`${sx}${z}`}>
            <mesh position={[sx * (CORE_HALF + 0.004), ARCH_TOP / 2, z]} material={m.trim}>
              <boxGeometry args={[0.01, ARCH_TOP, ARCH_HALF * 2]} />
            </mesh>
            <mesh position={[sx * (CORE_HALF + BODY_HALF) / 2, ARCH_TOP - 0.006, z]} material={m.trim}>
              <boxGeometry args={[BODY_HALF - CORE_HALF, 0.01, ARCH_HALF * 2]} />
            </mesh>
          </group>
        )),
      )}
      {/* Franja crema a lo largo de los costados */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.953, 0.66, 0]} material={m.accent}>
          <boxGeometry args={[0.01, 0.07, 3.85]} />
        </mesh>
      ))}
      {/* Bajos y estribos */}
      <mesh position={[0, -0.02, 0.02]} material={m.trim} castShadow>
        <boxGeometry args={[1.7, 0.1, 1.45]} />
      </mesh>
      {[-1.0, 1.0].map((x) => (
        <mesh key={x} position={[x, -0.06, 0.02]} material={m.steel} castShadow>
          <boxGeometry args={[0.22, 0.05, 1.3]} />
        </mesh>
      ))}

      {/* Salpicaderas (fender flares) siguiendo el borde del paso de rueda */}
      {[-1, 1].flatMap((s) =>
        [WHEEL_Z.front, WHEEL_Z.rear].map((z) => (
          <group key={`${s}${z}`} position={[s * 1.0, ARCH_TOP + 0.03, z]}>
            <mesh material={m.trim} castShadow>
              <boxGeometry args={[0.24, 0.07, ARCH_HALF * 1.45]} />
            </mesh>
            {[-1, 1].map((e) => (
              <mesh key={e} position={[0, -0.13, e * (ARCH_HALF * 0.86)]} rotation-x={e * 0.95} material={m.trim} castShadow>
                <boxGeometry args={[0.24, 0.07, 0.34]} />
              </mesh>
            ))}
          </group>
        )),
      )}

      {/* Manijas de puerta y línea de puerta */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[s * 0.958, 0.56, -0.05]} material={m.chrome}>
            <boxGeometry args={[0.02, 0.04, 0.16]} />
          </mesh>
          <mesh position={[s * 0.952, 0.38, 0.66]} material={m.trim}>
            <boxGeometry args={[0.01, 0.6, 0.015]} />
          </mesh>
          <mesh position={[s * 0.952, 0.38, -0.2]} material={m.trim}>
            <boxGeometry args={[0.01, 0.6, 0.015]} />
          </mesh>
        </group>
      ))}

      {type !== "buggy" ? (
        <>
      {/* ── Cabina hueca: marco de lámina, cristales transparentes y el interior a la vista ── */}
      {/* Cintura (bajo las ventanas) y marco superior, a los lados */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh ref={dent} position={[s * 0.86, 0.815, cabZ]} material={m.paint} castShadow>
            <boxGeometry args={[0.06, 0.17, cabLen, 1, 2, 12]} />
          </mesh>
          <mesh ref={dent} position={[s * 0.86, 1.35, cabZ]} material={m.paint} castShadow>
            <boxGeometry args={[0.06, 0.08, cabLen, 1, 1, 12]} />
          </mesh>
          {/* Postes: delantero, central (B) y trasero */}
          {(
            [
              [0.665, 0.07],
              [-0.085, 0.23],
              [cabZ - cabLen / 2 + 0.11, 0.18],
            ] as const
          ).map(([z, len]) => (
            <mesh key={z} ref={dent} position={[s * 0.86, 1.1, z]} material={m.paint} castShadow>
              <boxGeometry args={[0.06, 0.42, len, 1, 3, 1]} />
            </mesh>
          ))}
          {/* Postes A (a los lados del parabrisas) y esquinas traseras */}
          <mesh ref={dent} position={[s * 0.835, 1.07, 0.69]} rotation-x={-0.08} material={m.paint} castShadow>
            <boxGeometry args={[0.11, 0.5, 0.06, 1, 3, 1]} />
          </mesh>
          <mesh ref={dent} position={[s * 0.795, 1.1, cabZ - cabLen / 2 + 0.03]} material={m.paint} castShadow>
            <boxGeometry args={[0.19, 0.42, 0.06, 1, 3, 1]} />
          </mesh>
        </group>
      ))}
      {/* Frente (bajo el parabrisas) y parte trasera: abajo y arriba */}
      <mesh ref={dent} position={[0, 0.8, 0.67]} material={m.paint} castShadow>
        <boxGeometry args={[1.78, 0.135, 0.06, 8, 1, 1]} />
      </mesh>
      <mesh ref={dent} position={[0, 1.35, 0.68]} material={m.paint} castShadow>
        <boxGeometry args={[1.78, 0.08, 0.06, 8, 1, 1]} />
      </mesh>
      <mesh ref={dent} position={[0, 0.815, cabZ - cabLen / 2 + 0.03]} material={m.paint} castShadow>
        <boxGeometry args={[1.78, 0.17, 0.06, 8, 2, 1]} />
      </mesh>
      <mesh ref={dent} position={[0, 1.35, cabZ - cabLen / 2 + 0.03]} material={m.paint} castShadow>
        <boxGeometry args={[1.78, 0.08, 0.06, 8, 1, 1]} />
      </mesh>
      {/* Forro del techo (por dentro) */}
      <mesh position={[0, 1.37, cabZ]} material={m.fabric}>
        <boxGeometry args={[1.66, 0.015, cabLen - 0.1]} />
      </mesh>
      {/* Parabrisas */}
      <mesh ref={pane("front")} position={[0, 1.07, 0.71]} rotation-x={-0.08} material={m.glass} renderOrder={3}>
        <boxGeometry args={[1.56, 0.48, 0.02]} />
      </mesh>
      {/* Ventanas laterales (región "left" = lado -X) */}
      {[-1, 1].flatMap((s) =>
        sideWindows.map(([z, len]) => (
          <mesh key={`${s}${z}`} ref={pane(s < 0 ? "left" : "right")} position={[s * 0.875, 1.1, z]} material={m.glass} renderOrder={3}>
            <boxGeometry args={[0.012, 0.42, len]} />
          </mesh>
        )),
      )}
      {/* Ventana trasera */}
      <mesh ref={pane("rear")} position={[0, 1.1, cabZ - cabLen / 2 + 0.03]} material={m.glass} renderOrder={3}>
        <boxGeometry args={[1.4, 0.42, 0.012]} />
      </mesh>
      {/* Techo (color secundario) */}
      <RoundedBox ref={dent} args={[1.86, 0.1, cabLen + 0.12]} radius={0.04} smoothness={2} position={[0, 1.43, cabZ]} material={m.accent} castShadow />

        </>
      ) : (
        <BuggyCage m={m} />
      )}

      {/* ── Portaequipajes con carga ── */}
      {hasRack && (
      <group position={[0, 1.58, CABIN_Z + 0.1]}>
        {[-0.82, 0.82].map((x) => (
          <mesh key={x} geometry={tubes.side} material={m.steel} position={[x, 0, 0]} rotation-x={Math.PI / 2} />
        ))}
        {[-0.95, -0.3, 0.35, 1.0].map((z) => (
          <mesh key={z} geometry={tubes.cross} material={m.steel} position={[0, 0, z]} rotation-z={Math.PI / 2} />
        ))}
        {[-0.82, 0.82].flatMap((x) => [-1.0, 1.0].map((z) => <mesh key={`${x}${z}`} geometry={tubes.post} material={m.steel} position={[x, -0.07, z]} />))}
        {type === "overland" ? <RoofTent m={m} /> : (
        <>
        {/* Lona enrollada, maleta y bidones */}
        <mesh position={[0, 0.15, 0.55]} rotation-z={Math.PI / 2} material={m.tarp} castShadow>
          <cylinderGeometry args={[0.14, 0.14, 1.3, 10]} />
        </mesh>
        <RoundedBox args={[0.78, 0.3, 0.6]} radius={0.1} smoothness={2} position={[-0.33, 0.18, -0.25]} material={m.canvas} castShadow />
        <mesh position={[-0.33, 0.34, -0.25]} material={m.trim}>
          <boxGeometry args={[0.8, 0.02, 0.06]} />
        </mesh>
        {[0.3, 0.58].map((x) => (
          <group key={x} position={[x, 0.2, -0.75]}>
            <mesh material={m.olive} castShadow>
              <boxGeometry args={[0.24, 0.36, 0.44]} />
            </mesh>
            <mesh position={[0, 0.2, 0.12]} material={m.trim}>
              <boxGeometry args={[0.06, 0.06, 0.08]} />
            </mesh>
          </group>
        ))}
        </>
        )}
      </group>
      )}

      {/* Barra de luces LED (se ilumina con las luces): sobre el portaequipajes, el techo o la jaula */}
      {cfg.lightbar && (
        <group position={hasRack ? [0, 1.65, CABIN_Z + 1.2] : type === "buggy" ? [0, 1.6, 0.35] : [0, 1.52, 0.55]}>
          <mesh material={m.trim}>
            <boxGeometry args={[1.4, 0.13, 0.14]} />
          </mesh>
          <mesh position={[0, 0, 0.075]} material={m.headlight}>
            <boxGeometry args={[1.26, 0.07, 0.02]} />
          </mesh>
        </group>
      )}

      {/* Escalera trasera pegada a la puerta, del parachoques al techo */}
      {hardTop && (
      <group position={[-0.5, 0, -2.04]}>
        {[-0.15, 0.15].map((x) => (
          <group key={x}>
            <mesh position={[x, 1.0, 0]} material={m.steel}>
              <boxGeometry args={[0.04, 1.0, 0.04]} />
            </mesh>
            {[0.6, 1.4].map((y) => (
              <mesh key={y} position={[x, y, 0.03]} material={m.steel}>
                <boxGeometry args={[0.03, 0.03, 0.07]} />
              </mesh>
            ))}
          </group>
        ))}
        {[0.68, 0.92, 1.16, 1.4].map((y) => (
          <mesh key={y} position={[0, y, 0]} material={m.steel}>
            <boxGeometry args={[0.3, 0.03, 0.03]} />
          </mesh>
        ))}
      </group>
      )}

      {/* ── Frente ── */}
      {/* Capó */}
      <group ref={part("hood")} position={[0, 0.78, 1.32]}>
        <RoundedBox ref={dent} args={[1.84, 0.08, 1.34]} radius={0.03} smoothness={2} material={m.paint} castShadow />
        <mesh position={[0, 0.05, -0.1]} material={m.paint}>
          <boxGeometry args={[0.9, 0.03, 0.9]} />
        </mesh>
      </group>
      {/* Parrilla crema con ranuras */}
      <mesh position={[0, 0.45, 2.005]} material={m.accent}>
        <boxGeometry args={[0.8, 0.42, 0.03]} />
      </mesh>
      {[-0.27, -0.16, -0.05, 0.06, 0.17, 0.28].map((x) => (
        <mesh key={x} position={[x - 0.005, 0.45, 2.025]} material={m.trim}>
          <boxGeometry args={[0.05, 0.32, 0.02]} />
        </mesh>
      ))}

      {/* Faros redondos con aro cromado */}
      {(["headlightL", "headlightR"] as const).map((name) => {
        const x = name === "headlightL" ? -0.64 : 0.64;
        return (
          <group key={name}>
            <mesh ref={part(name)} geometry={lampGeo} position={[x, 0.48, 2.02]} material={m.headlight} />
            <mesh geometry={bezelGeo} position={[x, 0.48, 2.03]} material={m.chrome} />
          </group>
        );
      })}
      {/* Direccionales delanteras */}
      {[-0.64, 0.64].map((x) => (
        <mesh key={x} position={[x, 0.27, 2.02]} material={x > 0 ? m.blinkL : m.blinkR}>
          <boxGeometry args={[0.2, 0.08, 0.04]} />
        </mesh>
      ))}

      {/* Defensa delantera de acero con cabrestante, ganchos y faros auxiliares */}
      <group ref={part("bumperFront")} position={[0, 0.1, 2.14]}>
        <RoundedBox args={[2.06, 0.24, 0.26]} radius={0.05} smoothness={2} material={m.steel} castShadow />
        <mesh position={[0, 0.06, 0.16]} material={m.trim}>
          <boxGeometry args={[0.56, 0.2, 0.14]} />
        </mesh>
        <mesh position={[0, 0.06, 0.2]} rotation-z={Math.PI / 2} material={m.chrome}>
          <cylinderGeometry args={[0.07, 0.07, 0.4, 10]} />
        </mesh>
        <mesh position={[0, 0.06, 0.25]} material={m.steel}>
          <boxGeometry args={[0.14, 0.06, 0.06]} />
        </mesh>
        {[-0.68, 0.68].map((x) => (
          <mesh key={x} geometry={hookGeo} position={[x, -0.02, 0.16]} rotation-y={Math.PI / 2} material={m.red} />
        ))}
        {[-0.86, 0.86].map((x) => (
          <group key={x} position={[x, 0.24, 0.02]}>
            <mesh geometry={auxLampGeo} material={m.trim} />
            <mesh geometry={auxLampGeo} position={[0, 0, 0.02]} scale={[0.75, 0.75, 1]} material={m.headlight} />
          </group>
        ))}
        {/* Placa de protección */}
        <mesh position={[0, -0.18, -0.16]} rotation-x={0.45} material={m.steel}>
          <boxGeometry args={[1.2, 0.04, 0.42]} />
        </mesh>
      </group>

      {/* Snorkel (toma de aire elevada) */}
      {cfg.snorkel && type !== "buggy" && (
        <group position={[0.99, 0, 0.6]}>
          <mesh geometry={tubes.snorkel} position={[0, 1.0, 0]} material={m.trim} />
          <mesh position={[0, 1.5, 0.06]} material={m.trim}>
            <boxGeometry args={[0.14, 0.14, 0.26]} />
          </mesh>
        </group>
      )}

      {/* Espejos */}
      {(["mirrorL", "mirrorR"] as const).map((name) => {
        const s = name === "mirrorL" ? -1 : 1;
        return (
          <group key={name} ref={part(name)} position={[s * 1.0, 0.98, 0.42]} rotation-y={s * 0.3}>
            <mesh position={[-s * 0.06, -0.1, 0]} material={m.steel}>
              <boxGeometry args={[0.12, 0.03, 0.03]} />
            </mesh>
            <mesh material={m.trim} castShadow>
              <boxGeometry args={[0.15, 0.21, 0.05]} />
            </mesh>
            <mesh position={[0, 0, -0.026]} material={m.chrome}>
              <boxGeometry args={[0.13, 0.18, 0.006]} />
            </mesh>
            {/* Espejo del conductor: refleja de verdad en la vista interior */}
            {s === 1 && mirror && (
              <>
                <mesh position={[0, 0, -0.0295]} rotation-y={Math.PI} material={mirrors.side.material}>
                  <planeGeometry args={[0.13, 0.18]} />
                </mesh>
                <primitive object={mirrors.side.anchor} position={[0, 0, -0.04]} rotation-y={-0.35} />
              </>
            )}
          </group>
        );
      })}

      <Antenna m={m} />

      {/* ── Parte trasera ── */}
      {/* Calaveras: freno (rojo) arriba y direccional (ámbar) abajo, en ambos lados */}
      <mesh ref={part("taillightL")} position={[-0.8, 0.5, -2.02]} material={m.taillight}>
        <boxGeometry args={[0.2, 0.3, 0.05]} />
      </mesh>
      <mesh ref={part("taillightR")} position={[0.8, 0.5, -2.02]} material={m.taillight}>
        <boxGeometry args={[0.2, 0.3, 0.05]} />
      </mesh>
      {[-0.8, 0.8].map((x) => (
        <group key={x}>
          <mesh position={[x, 0.28, -2.02]} material={x > 0 ? m.blinkL : m.blinkR}>
            <boxGeometry args={[0.2, 0.11, 0.05]} />
          </mesh>
          <mesh position={[x, 0.5, -2.0]} material={m.trim}>
            <boxGeometry args={[0.26, 0.6, 0.03]} />
          </mesh>
        </group>
      ))}

      <group ref={part("bumperRear")} position={[0, 0.1, -2.1]}>
        <RoundedBox args={[2.02, 0.24, 0.24]} radius={0.05} smoothness={2} material={m.steel} castShadow />
        <mesh position={[0, -0.02, -0.18]} rotation-x={Math.PI / 2} material={m.chrome}>
          <torusGeometry args={[0.08, 0.025, 6, 12]} />
        </mesh>
        {/* Luces de reversa */}
        {[-0.55, 0.55].map((x) => (
          <mesh key={x} position={[x, 0.02, -0.125]} material={m.reverse}>
            <boxGeometry args={[0.16, 0.08, 0.02]} />
          </mesh>
        ))}
      </group>

      {/* Llanta de refacción en la puerta trasera */}
      <group ref={part("spoiler")} position={type === "pickup" ? [0, 0.98, -1.45] : type === "buggy" ? [0, 1.05, -1.25] : [0.15, 0.62, -2.2]} rotation-x={type === "pickup" ? -Math.PI / 2 : 0}>
        <mesh geometry={spareTireGeo} material={m.tire} castShadow />
        <mesh geometry={spareRimGeo} material={m.rim} />
      </group>

      {/* Loderas traseras */}
      {[-0.96, 0.96].map((x) => (
        <mesh key={x} position={[x, -0.12, -1.96]} material={m.trim}>
          <boxGeometry args={[0.42, 0.36, 0.03]} />
        </mesh>
      ))}

      {/* Punta del escape */}
      <mesh position={[-0.62, -0.08, -2.08]} rotation={[Math.PI / 2, 0, 0]} material={m.chrome}>
        <cylinderGeometry args={[0.065, 0.065, 0.24, 10]} />
      </mesh>

      {type === "pickup" && <PickupBed m={m} dent={dent} />}
      <Stickers cfg={cfg} />

      <Underside m={m} />
    </group>
  );
}

// ── Variantes del garaje ──

/** Pinta el color secundario y el de los rines según la configuración. */
export function applyCarColors(m: CarMaterials, cfg: CarConfig) {
  m.accent.color.set(cfg.accent);
  m.rim.color.set(cfg.rimColor);
}

/** Buggy: jaula de tubos sobre la tina (sin cristales ni puertas). */
function BuggyCage({ m }: { m: CarMaterials }) {
  const R = 0.045;
  const top = 1.55;
  return (
    <group>
      {[-1, 1].map((s) => (
        <group key={s}>
          <Rod a={[s * 0.82, 0.76, 0.78]} b={[s * 0.78, top, 0.42]} r={R} material={m.steel} />
          <Rod a={[s * 0.78, top, 0.42]} b={[s * 0.78, top, -0.78]} r={R} material={m.steel} />
          <Rod a={[s * 0.84, 0.74, -0.85]} b={[s * 0.78, top, -0.78]} r={R} material={m.steel} />
          <Rod a={[s * 0.78, top, -0.78]} b={[s * 0.7, 0.8, -1.85]} r={R} material={m.steel} />
          {/* Barra de puerta */}
          <Rod a={[s * 0.88, 0.98, 0.65]} b={[s * 0.88, 0.98, -0.82]} r={R * 0.8} material={m.steel} />
        </group>
      ))}
      {[0.42, -0.78].map((z) => (
        <Rod key={z} a={[-0.78, top, z]} b={[0.78, top, z]} r={R} material={m.steel} />
      ))}
      <Rod a={[-0.84, 0.74, -0.85]} b={[0.84, 0.74, -0.85]} r={R} material={m.steel} />
      {/* Techo de lona y cubierta del motor (atrás) */}
      <mesh position={[0, top + 0.05, -0.18]} material={m.accent} castShadow>
        <boxGeometry args={[1.62, 0.04, 1.28]} />
      </mesh>
      <mesh position={[0, 0.83, -1.45]} rotation-x={0.12} material={m.trim} castShadow>
        <boxGeometry args={[1.6, 0.16, 1.0]} />
      </mesh>
      {/* Tablero bajo y red de seguridad */}
      <mesh position={[0, 0.8, 0.66]} material={m.paint} castShadow>
        <boxGeometry args={[1.78, 0.12, 0.08]} />
      </mesh>
    </group>
  );
}

/** Overlander: casa de campaña plegada sobre el portaequipajes y toldo enrollado. */
function RoofTent({ m }: { m: CarMaterials }) {
  return (
    <group>
      <RoundedBox args={[1.62, 0.32, 1.95]} radius={0.06} smoothness={2} position={[0, 0.22, -0.05]} material={m.accent} castShadow />
      {[-0.6, 0.5].map((z) => (
        <mesh key={z} position={[0, 0.39, z]} material={m.trim}>
          <boxGeometry args={[1.66, 0.02, 0.05]} />
        </mesh>
      ))}
      <mesh position={[0.9, 0.05, 0]} rotation-x={Math.PI / 2} material={m.canvas} castShadow>
        <cylinderGeometry args={[0.08, 0.08, 2.0, 10]} />
      </mesh>
    </group>
  );
}

/** Pickup: caja abierta detrás de la cabina y barra antivuelco. */
function PickupBed({ m, dent }: { m: CarMaterials; dent: (el: Mesh | null) => void }) {
  return (
    <group>
      {[-1, 1].map((s) => (
        <mesh key={s} ref={dent} position={[s * 0.9, 0.88, -1.31]} material={m.paint} castShadow>
          <boxGeometry args={[0.07, 0.28, 1.38, 1, 2, 8]} />
        </mesh>
      ))}
      <mesh ref={dent} position={[0, 0.88, -1.98]} material={m.paint} castShadow>
        <boxGeometry args={[1.86, 0.28, 0.06, 8, 2, 1]} />
      </mesh>
      <mesh position={[0, 0.88, -0.63]} material={m.paint}>
        <boxGeometry args={[1.86, 0.28, 0.05]} />
      </mesh>
      <mesh position={[0, 0.755, -1.31]} material={m.trim} receiveShadow>
        <boxGeometry args={[1.72, 0.02, 1.36]} />
      </mesh>
      {/* Barra antivuelco */}
      {[-0.82, 0.82].map((x) => (
        <Rod key={x} a={[x, 0.74, -0.78]} b={[x * 0.92, 1.48, -0.78]} r={0.05} material={m.steel} />
      ))}
      <Rod a={[-0.76, 1.48, -0.78]} b={[0.76, 1.48, -0.78]} r={0.05} material={m.steel} />
    </group>
  );
}

/** Calcomanía lateral o de cofre dibujada en un canvas (color secundario y número). */
function stickerTexture(cfg: CarConfig, w: number, h: number, frontRight: boolean, side: boolean) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  const X = (x: number) => (frontRight ? x : w - x);
  g.fillStyle = cfg.accent;
  g.strokeStyle = "rgba(20,16,28,0.55)";
  g.lineWidth = 4;
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  if (cfg.sticker === "franjas") {
    if (side) {
      g.fillRect(0, h * 0.18, w, h * 0.12);
      g.fillRect(0, h * 0.38, w, h * 0.06);
    } else {
      g.fillRect(w * 0.3, 0, w * 0.14, h);
      g.fillRect(w * 0.56, 0, w * 0.14, h);
    }
  } else if (cfg.sticker === "llamas" && side) {
    // Lenguas de fuego que nacen adelante y se estiran hacia atrás.
    for (let i = 0; i < 6; i++) {
      const y = h * (0.25 + i * 0.1);
      const len = w * (0.35 + rnd() * 0.25);
      g.beginPath();
      g.moveTo(X(w * 0.98), y - h * 0.08);
      g.bezierCurveTo(X(w * 0.8), y - h * 0.2, X(w - len * 0.7), y + h * 0.1, X(w - len), y - h * 0.05);
      g.bezierCurveTo(X(w - len * 0.6), y + h * 0.12, X(w * 0.8), y + h * 0.1, X(w * 0.98), y + h * 0.08);
      g.closePath();
      g.fill();
      g.stroke();
    }
  } else if (cfg.sticker === "llamas") {
    for (let i = 0; i < 5; i++) {
      const x = w * (0.15 + i * 0.17);
      g.beginPath();
      g.moveTo(x - w * 0.07, h);
      g.bezierCurveTo(x - w * 0.09, h * 0.6, x + w * 0.05, h * 0.5, x, h * (0.15 + rnd() * 0.2));
      g.bezierCurveTo(x + w * 0.1, h * 0.5, x + w * 0.08, h * 0.7, x + w * 0.07, h);
      g.closePath();
      g.fill();
      g.stroke();
    }
  } else if (cfg.sticker === "rally") {
    if (side) {
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        const x0 = X(w * (0.06 + i * 0.07));
        const d = frontRight ? 1 : -1;
        g.moveTo(x0, h);
        g.lineTo(x0 + d * w * 0.04, h);
        g.lineTo(x0 + d * w * 0.12, 0);
        g.lineTo(x0 + d * w * 0.08, 0);
        g.closePath();
        g.fill();
      }
      g.fillRect(0, h * 0.82, w, h * 0.05);
    } else {
      g.fillRect(w * 0.42, 0, w * 0.16, h);
    }
  } else if (cfg.sticker === "camuflaje") {
    for (let i = 0; i < 26; i++) {
      g.fillStyle = i % 3 === 0 ? "rgba(30,34,26,0.75)" : cfg.accent;
      g.beginPath();
      g.ellipse(rnd() * w, rnd() * h, (0.04 + rnd() * 0.07) * w, (0.15 + rnd() * 0.25) * h, rnd() * 3, 0, Math.PI * 2);
      g.fill();
    }
  }
  // Número de carreras: en las puertas (lados) y en el cofre.
  if (cfg.number > 0) {
    const cx = side ? X(w * 0.6) : w / 2;
    const cy = side ? h * 0.42 : h * 0.55;
    const r = side ? h * 0.3 : h * 0.3;
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = r * 0.12;
    g.strokeStyle = "#1a1624";
    g.stroke();
    g.fillStyle = "#1a1624";
    g.font = `700 ${Math.round(r * 1.15)}px Fredoka, system-ui, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(String(cfg.number), cx, cy + r * 0.06);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Stickers y número sobre los costados y el cofre. */
function Stickers({ cfg }: { cfg: CarConfig }) {
  const show = cfg.sticker !== "ninguno" || cfg.number > 0;
  const mats = useMemo(() => {
    if (!show) return null;
    const mk = (t: CanvasTexture) => new MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -4, side: DoubleSide });
    return {
      left: mk(stickerTexture(cfg, 1024, 160, true, true)),
      right: mk(stickerTexture(cfg, 1024, 160, false, true)),
      hood: mk(stickerTexture(cfg, 512, 360, true, false)),
    };
  }, [show, cfg]);
  useEffect(
    () => () => {
      if (mats) for (const x of Object.values(mats)) {
        x.map?.dispose();
        x.dispose();
      }
    },
    [mats],
  );
  if (!mats) return null;
  return (
    <group>
      <mesh position={[-0.962, 0.42, 0]} rotation-y={-Math.PI / 2} material={mats.left} renderOrder={2}>
        <planeGeometry args={[3.7, 0.58]} />
      </mesh>
      <mesh position={[0.962, 0.42, 0]} rotation-y={Math.PI / 2} material={mats.right} renderOrder={2}>
        <planeGeometry args={[3.7, 0.58]} />
      </mesh>
      <mesh position={[0, 0.828, 1.34]} rotation-x={-Math.PI / 2} material={mats.hood} renderOrder={2}>
        <planeGeometry args={[1.7, 1.2]} />
      </mesh>
    </group>
  );
}

// ── Bajos: chasis de largueros, escape con silenciador, transfer, cardanes, diferenciales y tanque ──

/** Centro de los diferenciales (fijos al chasis; las flechas a las ruedas las estira Car). */
export const DIFF_Y = -0.14;
const rodGeo = new CylinderGeometry(1, 1, 1, 8);
const _ra = new Vector3();
const _rb = new Vector3();
const _Yup = new Vector3(0, 1, 0);

/** Tubo/barra recta entre dos puntos (geometría unitaria escalada). */
function Rod({ a, b, r, material }: { a: [number, number, number]; b: [number, number, number]; r: number; material: MeshStandardMaterial }) {
  const t = useMemo(() => {
    _ra.set(...a);
    _rb.set(...b);
    const d = _rb.clone().sub(_ra);
    const len = d.length();
    return { pos: _ra.clone().add(_rb).multiplyScalar(0.5), q: new Quaternion().setFromUnitVectors(_Yup, d.normalize()), len };
  }, [a, b]);
  return <mesh geometry={rodGeo} material={material} position={t.pos} quaternion={t.q} scale={[r, t.len, r]} castShadow />;
}

const EXHAUST: [number, number, number][] = [
  [-0.3, -0.05, 1.15], // múltiple (bajo el motor)
  [-0.42, -0.22, 0.75],
  [-0.45, -0.24, -0.25], // entra al silenciador
];
const TAILPIPE: [number, number, number][] = [
  [-0.45, -0.24, -0.95], // sale del silenciador
  [-0.55, -0.2, -1.55],
  [-0.62, -0.1, -1.96],
];
const TRANSFER: [number, number, number] = [0.05, -0.2, 0.25];

function Underside({ m }: { m: CarMaterials }) {
  return (
    <group>
      {/* Largueros del chasis */}
      {[-0.56, 0.56].map((x) => (
        <mesh key={x} position={[x, -0.12, 0]} material={m.trim} castShadow>
          <boxGeometry args={[0.1, 0.14, 3.9]} />
        </mesh>
      ))}
      {[1.75, -1.75].map((z) => (
        <mesh key={z} position={[0, -0.12, z]} material={m.trim}>
          <boxGeometry args={[1.12, 0.1, 0.1]} />
        </mesh>
      ))}
      {/* Cárter del motor y caja de cambios */}
      <mesh position={[0, -0.16, 1.05]} material={m.steel}>
        <boxGeometry args={[0.46, 0.18, 0.5]} />
      </mesh>
      <mesh position={[0.05, -0.18, 0.62]} rotation-x={Math.PI / 2} material={m.steel}>
        <cylinderGeometry args={[0.13, 0.17, 0.42, 10]} />
      </mesh>
      {/* Caja de transferencia (4x4) */}
      <mesh position={TRANSFER} material={m.steel} castShadow>
        <boxGeometry args={[0.3, 0.2, 0.26]} />
      </mesh>
      {/* Cardanes a los diferenciales */}
      <Rod a={TRANSFER} b={[0, DIFF_Y, WHEEL_Z.front - 0.16]} r={0.04} material={m.steel} />
      <Rod a={TRANSFER} b={[0, DIFF_Y, WHEEL_Z.rear + 0.16]} r={0.045} material={m.steel} />
      {/* Diferenciales (calabazas) */}
      {[WHEEL_Z.front, WHEEL_Z.rear].map((z) => (
        <group key={z} position={[0, DIFF_Y, z]}>
          <mesh material={m.steel} castShadow>
            <sphereGeometry args={[0.17, 10, 8]} />
          </mesh>
          <mesh position={[0, 0, z > 0 ? 0.13 : -0.13]} rotation-x={Math.PI / 2} material={m.trim}>
            <cylinderGeometry args={[0.12, 0.12, 0.06, 10]} />
          </mesh>
        </group>
      ))}
      {/* Escape: tubo, silenciador y cola hasta la punta */}
      {EXHAUST.slice(1).map((b, i) => (
        <Rod key={i} a={EXHAUST[i]!} b={b} r={0.04} material={m.steel} />
      ))}
      <mesh position={[-0.45, -0.24, -0.6]} rotation-x={Math.PI / 2} material={m.steel} castShadow>
        <cylinderGeometry args={[0.12, 0.12, 0.72, 12]} />
      </mesh>
      {[-0.24, -0.96].map((z) => (
        <mesh key={z} position={[-0.45, -0.24, z]} rotation-x={Math.PI / 2} material={m.trim}>
          <cylinderGeometry args={[0.125, 0.125, 0.03, 12]} />
        </mesh>
      ))}
      {TAILPIPE.slice(1).map((b, i) => (
        <Rod key={i} a={TAILPIPE[i]!} b={b} r={0.04} material={m.steel} />
      ))}
      {/* Tanque de gasolina */}
      <mesh position={[0.42, -0.2, -0.75]} material={m.trim} castShadow>
        <boxGeometry args={[0.5, 0.2, 0.62]} />
      </mesh>
      {[-0.55, -0.95].map((z) => (
        <mesh key={z} position={[0.42, -0.3, z]} material={m.steel}>
          <boxGeometry args={[0.54, 0.015, 0.04]} />
        </mesh>
      ))}
    </group>
  );
}

// ── Antena con banderín que se balancea con la inercia ──

const _q = new Quaternion();
const _v = new Vector3();

function Antenna({ m }: { m: CarMaterials }) {
  const pivot = useRef<Group>(null);
  const flag = useRef<Mesh>(null);
  const s = useRef({ prev: new Vector3(), ax: 0, az: 0, vx: 0, vz: 0, t: 0 });
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const st = s.current;
    if (!pivot.current || dt <= 0) return;
    // Aceleración en espacio del coche: frenar inclina la antena hacia delante, girar hacia el lado.
    _v.copy(carState.velocity).sub(st.prev).divideScalar(dt);
    st.prev.copy(carState.velocity);
    _q.copy(carState.quaternion).invert();
    _v.applyQuaternion(_q);
    const tx = Math.max(-0.6, Math.min(0.6, -_v.z * 0.04));
    const tz = Math.max(-0.6, Math.min(0.6, _v.x * 0.04));
    // Muelle amortiguado (oscila un poco antes de quedarse quieta).
    st.vx += ((tx - st.ax) * 90 - st.vx * 6) * dt;
    st.vz += ((tz - st.az) * 90 - st.vz * 6) * dt;
    st.ax += st.vx * dt;
    st.az += st.vz * dt;
    pivot.current.rotation.set(st.ax, 0, st.az);
    st.t += dt;
    if (flag.current) flag.current.rotation.y = Math.sin(st.t * (6 + Math.abs(carState.speed) * 0.5)) * (0.2 + Math.min(0.5, Math.abs(carState.speed) * 0.03));
  });
  return (
    <group ref={pivot} position={[-0.92, 0.82, 1.62]}>
      <mesh position={[0, 0.7, 0]} material={m.trim}>
        <cylinderGeometry args={[0.012, 0.02, 1.4, 5]} />
      </mesh>
      <mesh ref={flag} position={[0, 1.32, 0]} material={m.tarp}>
        <boxGeometry args={[0.01, 0.14, 0.24]} />
      </mesh>
    </group>
  );
}

// ── Rueda todoterreno: banda con tacos alternos + rin de acero crema ──

const TIRE_CORE_R = WHEEL_RADIUS - 0.06;
const tireGeo = new CylinderGeometry(TIRE_CORE_R, TIRE_CORE_R, WHEEL_WIDTH, 18).rotateZ(Math.PI / 2);
const lugGeo = (() => {
  const lugs: BoxGeometry[] = [];
  const N = 16;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    // Dos hileras de tacos desfasadas (patrón típico de llanta de lodo).
    for (const side of [-1, 1]) {
      const g = new BoxGeometry(WHEEL_WIDTH * 0.46, 0.1, 0.17);
      g.translate(side * WHEEL_WIDTH * 0.25, 0, 0);
      g.rotateX(side * 0.25);
      g.translate(0, TIRE_CORE_R + 0.025, 0);
      g.rotateX(a + (side > 0 ? Math.PI / N : 0));
      lugs.push(g);
    }
  }
  return mergeGeometries(lugs)!;
})();
const rimGeo = new CylinderGeometry(WHEEL_RADIUS * 0.52, WHEEL_RADIUS * 0.52, WHEEL_WIDTH + 0.02, 12).rotateZ(Math.PI / 2);
const rimDishGeo = new CylinderGeometry(WHEEL_RADIUS * 0.3, WHEEL_RADIUS * 0.36, WHEEL_WIDTH + 0.05, 10).rotateZ(Math.PI / 2);
const hubGeo = new CylinderGeometry(0.08, 0.1, WHEEL_WIDTH + 0.09, 6).rotateZ(Math.PI / 2);
// Rin de radios: seis rayos por cada cara.
const spokesGeo = (() => {
  const parts: BoxGeometry[] = [];
  for (const side of [-1, 1])
    for (let i = 0; i < 6; i++) {
      const g = new BoxGeometry(0.04, WHEEL_RADIUS * 0.5, 0.07);
      g.translate(0, WHEEL_RADIUS * 0.25, 0);
      g.rotateX((i / 6) * Math.PI * 2);
      g.translate(side * (WHEEL_WIDTH / 2 + 0.03), 0, 0);
      parts.push(g);
    }
  return mergeGeometries(parts)!;
})();
// Beadlock: aro exterior grueso con tornillos.
const beadGeo = (() => {
  const out = [] as (BoxGeometry | TorusGeometry)[];
  for (const side of [-1, 1]) {
    out.push(new TorusGeometry(WHEEL_RADIUS * 0.5, 0.035, 6, 20).rotateY(Math.PI / 2).translate(side * (WHEEL_WIDTH / 2 + 0.025), 0, 0) as TorusGeometry);
    for (let i = 0; i < 10; i++) {
      const b = new BoxGeometry(0.03, 0.03, 0.03);
      b.translate(side * (WHEEL_WIDTH / 2 + 0.05), WHEEL_RADIUS * 0.5, 0);
      b.rotateX((i / 10) * Math.PI * 2);
      out.push(b);
    }
  }
  return mergeGeometries(out.map((g) => (g.index ? g.toNonIndexed() : g)))!;
})();

/**
 * Rueda: el grupo exterior gira con la dirección (eje Y) y el interior rueda (eje X).
 */
export const Wheel = forwardRef<Group, { m: CarMaterials; rim?: RimStyle }>(function Wheel({ m, rim = "acero" }, ref) {
  return (
    <group ref={ref}>
      <group name="spin">
        <mesh geometry={tireGeo} material={m.tire} castShadow />
        <mesh geometry={lugGeo} material={m.tire} castShadow />
        <mesh geometry={rimGeo} material={rim === "cromo" ? m.chrome : m.rim} />
        {rim === "radios" ? <mesh geometry={spokesGeo} material={m.rim} /> : <mesh geometry={rimDishGeo} material={rim === "cromo" ? m.chrome : rim === "beadlock" ? m.trim : m.steel} />}
        {rim === "beadlock" && <mesh geometry={beadGeo} material={m.steel} />}
        <mesh geometry={hubGeo} material={m.chrome} />
      </group>
    </group>
  );
});
