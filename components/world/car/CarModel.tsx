"use client";

import { forwardRef, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import { BoxGeometry, CylinderGeometry, Group, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, Quaternion, TorusGeometry, Vector3, type WebGLProgramParametersWithUniforms } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { carState } from "@/lib/carState";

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

function withMud<T extends MeshStandardMaterial>(m: T): T {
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
export function useCarMaterials(color = PAINT_COLOR) {
  return useMemo(
    () => ({
      // Pintura satinada de 4x4 clásica (menos "deportiva" que el barniz brillante).
      paint: withMud(new MeshPhysicalMaterial({ color, roughness: 0.52, metalness: 0.08, clearcoat: 0.35, clearcoatRoughness: 0.4 })),
      accent: withMud(new MeshPhysicalMaterial({ color: "#f4eee2", roughness: 0.5, clearcoat: 0.3 })),
      glass: new MeshPhysicalMaterial({ color: "#26384c", roughness: 0.08, metalness: 0.55, clearcoat: 1 }),
      trim: withMud(new MeshStandardMaterial({ color: "#26232b", roughness: 0.8, metalness: 0.1 })),
      steel: withMud(new MeshStandardMaterial({ color: "#4a4852", roughness: 0.45, metalness: 0.7 })),
      chrome: new MeshStandardMaterial({ color: "#d4d7dd", roughness: 0.22, metalness: 0.9 }),
      tire: withMud(new MeshStandardMaterial({ color: "#1c1b20", roughness: 0.95, flatShading: true })),
      rim: withMud(new MeshStandardMaterial({ color: "#efe9dc", roughness: 0.45, metalness: 0.3 })),
      red: withMud(new MeshStandardMaterial({ color: "#d42a2a", roughness: 0.5 })),
      // Direccionales: un material por lado (+X es la izquierda del conductor) para que parpadeen.
      blinkL: new MeshStandardMaterial({ color: "#ffb347", emissive: "#ff8a00", emissiveIntensity: 0.25, toneMapped: false }),
      blinkR: new MeshStandardMaterial({ color: "#ffb347", emissive: "#ff8a00", emissiveIntensity: 0.25, toneMapped: false }),
      reverse: new MeshStandardMaterial({ color: "#f4f4f4", emissive: "#ffffff", emissiveIntensity: 0, toneMapped: false }),
      canvas: new MeshStandardMaterial({ color: "#c7a26c", roughness: 0.95 }),
      olive: new MeshStandardMaterial({ color: "#56703f", roughness: 0.7 }),
      tarp: new MeshStandardMaterial({ color: "#e88a3a", roughness: 0.9 }),
      headlight: new MeshStandardMaterial({ color: "#fffbe8", emissive: "#fff2c4", emissiveIntensity: 4, toneMapped: false }),
      taillight: new MeshStandardMaterial({ color: "#ff2d3d", emissive: "#ff1a2e", emissiveIntensity: 1.5, toneMapped: false }),
    }),
    [color],
  );
}

export type CarMaterials = ReturnType<typeof useCarMaterials>;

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
/** Mallas que se abollan al chocar. */
export type DentRefs = Mesh[];

interface CarBodyProps {
  m: CarMaterials;
  parts: PartRefs;
  dents: DentRefs;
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
export function CarBody({ m, parts, dents }: CarBodyProps) {
  const part = (name: PartName) => (el: Object3D | null) => void (parts[name] = el);
  const dent = (el: Mesh | null) => {
    if (el && !dents.includes(el)) dents.push(el);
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
      <mesh position={[0, -0.06, 0.02]} material={m.trim} castShadow>
        <boxGeometry args={[1.7, 0.2, 1.45]} />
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

      {/* ── Cabina con ventanas de marco ── */}
      <RoundedBox ref={dent} args={[1.78, 0.66, CABIN_LEN]} radius={0.05} smoothness={2} position={[0, 1.06, CABIN_Z]} material={m.paint} castShadow />
      {/* Parabrisas */}
      <mesh position={[0, 1.07, 0.71]} rotation-x={-0.08} material={m.glass}>
        <boxGeometry args={[1.56, 0.48, 0.03]} />
      </mesh>
      {/* Ventanas laterales */}
      {[-1, 1].flatMap((s) =>
        SIDE_WINDOWS.map(([z, len]) => (
          <mesh key={`${s}${z}`} position={[s * 0.892, 1.1, z]} material={m.glass}>
            <boxGeometry args={[0.02, 0.42, len]} />
          </mesh>
        )),
      )}
      {/* Ventana trasera */}
      <mesh position={[0, 1.1, CABIN_Z - CABIN_LEN / 2 - 0.005]} material={m.glass}>
        <boxGeometry args={[1.4, 0.42, 0.02]} />
      </mesh>
      {/* Techo blanco */}
      <RoundedBox ref={dent} args={[1.86, 0.1, CABIN_LEN + 0.12]} radius={0.04} smoothness={2} position={[0, 1.43, CABIN_Z]} material={m.accent} castShadow />

      {/* ── Portaequipajes con carga ── */}
      <group position={[0, 1.58, CABIN_Z + 0.1]}>
        {[-0.82, 0.82].map((x) => (
          <mesh key={x} geometry={tubes.side} material={m.steel} position={[x, 0, 0]} rotation-x={Math.PI / 2} />
        ))}
        {[-0.95, -0.3, 0.35, 1.0].map((z) => (
          <mesh key={z} geometry={tubes.cross} material={m.steel} position={[0, 0, z]} rotation-z={Math.PI / 2} />
        ))}
        {[-0.82, 0.82].flatMap((x) => [-1.0, 1.0].map((z) => <mesh key={`${x}${z}`} geometry={tubes.post} material={m.steel} position={[x, -0.07, z]} />))}
        {/* Barra de luces LED (se ilumina con las luces) */}
        <mesh position={[0, 0.07, 1.1]} material={m.trim}>
          <boxGeometry args={[1.4, 0.13, 0.14]} />
        </mesh>
        <mesh position={[0, 0.07, 1.175]} material={m.headlight}>
          <boxGeometry args={[1.26, 0.07, 0.02]} />
        </mesh>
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
      </group>

      {/* Escalera trasera pegada a la puerta, del parachoques al techo */}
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
        <mesh key={x} position={[x, 0.22, 2.02]} material={x > 0 ? m.blinkL : m.blinkR}>
          <boxGeometry args={[0.16, 0.08, 0.03]} />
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
      <group position={[0.99, 0, 0.6]}>
        <mesh geometry={tubes.snorkel} position={[0, 1.0, 0]} material={m.trim} />
        <mesh position={[0, 1.5, 0.06]} material={m.trim}>
          <boxGeometry args={[0.14, 0.14, 0.26]} />
        </mesh>
      </group>

      {/* Espejos */}
      {(["mirrorL", "mirrorR"] as const).map((name) => {
        const s = name === "mirrorL" ? -1 : 1;
        return (
          <group key={name} ref={part(name)} position={[s * 1.0, 0.98, 0.6]}>
            <mesh position={[-s * 0.06, -0.1, 0]} material={m.steel}>
              <boxGeometry args={[0.12, 0.03, 0.03]} />
            </mesh>
            <mesh material={m.trim} castShadow>
              <boxGeometry args={[0.06, 0.2, 0.16]} />
            </mesh>
            <mesh position={[0, 0, -0.085]} material={m.chrome}>
              <boxGeometry args={[0.05, 0.16, 0.01]} />
            </mesh>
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
      <group ref={part("spoiler")} position={[0.15, 0.62, -2.2]}>
        <mesh geometry={spareTireGeo} material={m.tire} castShadow />
        <mesh geometry={spareRimGeo} material={m.rim} />
      </group>

      {/* Loderas traseras */}
      {[-0.96, 0.96].map((x) => (
        <mesh key={x} position={[x, -0.12, -1.96]} material={m.trim}>
          <boxGeometry args={[0.42, 0.36, 0.03]} />
        </mesh>
      ))}

      {/* Escape */}
      <mesh position={[-0.62, -0.08, -2.08]} rotation={[Math.PI / 2, 0, 0]} material={m.chrome}>
        <cylinderGeometry args={[0.065, 0.065, 0.24, 10]} />
      </mesh>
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

/**
 * Rueda: el grupo exterior gira con la dirección (eje Y) y el interior rueda (eje X).
 */
export const Wheel = forwardRef<Group, { m: CarMaterials }>(function Wheel({ m }, ref) {
  return (
    <group ref={ref}>
      <group name="spin">
        <mesh geometry={tireGeo} material={m.tire} castShadow />
        <mesh geometry={lugGeo} material={m.tire} castShadow />
        <mesh geometry={rimGeo} material={m.rim} />
        <mesh geometry={rimDishGeo} material={m.steel} />
        <mesh geometry={hubGeo} material={m.chrome} />
      </group>
    </group>
  );
});
