"use client";

import { forwardRef, useMemo } from "react";
import { RoundedBox } from "@react-three/drei";
import { CylinderGeometry, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, TorusGeometry } from "three";

/** Llantas todoterreno: grandes y anchas. */
export const WHEEL_RADIUS = 0.55;
export const WHEEL_WIDTH = 0.42;
export const PAINT_COLOR = "#ff5a4e";

/** Materiales del coche: compartidos para que el coche tenga pocas draw calls. */
export function useCarMaterials(color = PAINT_COLOR) {
  return useMemo(
    () => ({
      paint: new MeshPhysicalMaterial({ color, roughness: 0.38, metalness: 0.2, clearcoat: 0.8, clearcoatRoughness: 0.15 }),
      accent: new MeshPhysicalMaterial({ color: "#fff6ea", roughness: 0.45, clearcoat: 0.5 }),
      glass: new MeshPhysicalMaterial({ color: "#1b2536", roughness: 0.05, metalness: 0.7, clearcoat: 1 }),
      // Plástico/metal negro mate de los accesorios 4x4.
      trim: new MeshStandardMaterial({ color: "#1f1d24", roughness: 0.75, metalness: 0.15 }),
      steel: new MeshStandardMaterial({ color: "#3a3842", roughness: 0.45, metalness: 0.7 }),
      chrome: new MeshStandardMaterial({ color: "#c9ccd3", roughness: 0.25, metalness: 0.9 }),
      tire: new MeshStandardMaterial({ color: "#18171c", roughness: 0.95, flatShading: true }),
      rim: new MeshStandardMaterial({ color: "#2b2a31", roughness: 0.4, metalness: 0.7 }),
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
const lampGeo = new CylinderGeometry(0.17, 0.17, 0.08, 16).rotateX(Math.PI / 2);
const auxLampGeo = new CylinderGeometry(0.11, 0.11, 0.1, 12).rotateX(Math.PI / 2);
const spareTireGeo = new CylinderGeometry(0.46, 0.46, 0.3, 14).rotateX(Math.PI / 2);
const spareRimGeo = new CylinderGeometry(0.26, 0.26, 0.32, 8).rotateX(Math.PI / 2);
const tubeGeo = (len: number) => new CylinderGeometry(0.035, 0.035, len, 6);

/**
 * Todoterreno low-poly estilizado (genérico, sin marca). El frente apunta a +Z.
 * Carrocería alta sobre llantas grandes, salpicaderas, defensa con faros auxiliares,
 * barra de luces en el techo, llanta de refacción, snorkel y estribos.
 */
export function CarBody({ m, parts, dents }: CarBodyProps) {
  const part = (name: PartName) => (el: Object3D | null) => void (parts[name] = el);
  const dent = (el: Mesh | null) => {
    if (el && !dents.includes(el)) dents.push(el);
  };
  const tubes = useMemo(() => ({ side: tubeGeo(2.2), cross: tubeGeo(1.7), post: tubeGeo(0.16) }), []);

  return (
    <group>
      {/* Carrocería principal (abollable) */}
      <RoundedBox ref={dent} args={[1.95, 0.72, 4.05]} radius={0.12} smoothness={2} position={[0, 0.42, 0]} material={m.paint} castShadow receiveShadow />
      {/* Franja inferior oscura (protección de bajos) */}
      <mesh position={[0, 0.1, 0]} material={m.trim} castShadow>
        <boxGeometry args={[2.0, 0.16, 4.1]} />
      </mesh>

      {/* Cabina de cristal cuadrada (abollable) y techo */}
      <RoundedBox ref={dent} args={[1.8, 0.74, 2.25]} radius={0.08} smoothness={2} position={[0, 1.15, -0.4]} material={m.glass} castShadow />
      <RoundedBox ref={dent} args={[1.88, 0.1, 2.32]} radius={0.04} smoothness={2} position={[0, 1.56, -0.4]} material={m.paint} castShadow />
      {/* Pilares */}
      {[-0.9, 0.9].map((x) => (
        <mesh key={x} position={[x, 1.15, 0.68]} rotation-x={0.12} material={m.paint}>
          <boxGeometry args={[0.08, 0.76, 0.1]} />
        </mesh>
      ))}

      {/* Portaequipajes del techo con barra de luces LED (se ilumina con las luces) */}
      <group position={[0, 1.7, -0.4]}>
        {[-0.82, 0.82].map((x) => (
          <mesh key={x} geometry={tubes.side} material={m.steel} position={[x, 0, 0]} rotation-x={Math.PI / 2} />
        ))}
        {[-0.85, 0, 0.85].map((z) => (
          <mesh key={z} geometry={tubes.cross} material={m.steel} position={[0, 0, z]} rotation-z={Math.PI / 2} />
        ))}
        {[-0.82, 0.82].flatMap((x) => [-0.95, 0.95].map((z) => <mesh key={`${x}${z}`} geometry={tubes.post} material={m.steel} position={[x, -0.07, z]} />))}
        <mesh position={[0, 0.06, 1.0]} material={m.trim}>
          <boxGeometry args={[1.5, 0.13, 0.16]} />
        </mesh>
        <mesh position={[0, 0.06, 1.085]} material={m.headlight}>
          <boxGeometry args={[1.36, 0.07, 0.02]} />
        </mesh>
      </group>

      {/* Capó con toma de aire y franjas */}
      <group ref={part("hood")} position={[0, 0.82, 1.2]}>
        <RoundedBox ref={dent} args={[1.86, 0.12, 1.5]} radius={0.05} smoothness={2} material={m.paint} castShadow />
        <mesh position={[0, 0.09, 0.05]} material={m.trim}>
          <boxGeometry args={[0.7, 0.07, 0.5]} />
        </mesh>
        {[-0.5, 0.5].map((x) => (
          <mesh key={x} position={[x, 0.065, 0]} material={m.accent}>
            <boxGeometry args={[0.14, 0.01, 1.46]} />
          </mesh>
        ))}
      </group>

      {/* Parrilla con barras */}
      <mesh position={[0, 0.5, 2.03]} material={m.trim}>
        <boxGeometry args={[0.9, 0.42, 0.04]} />
      </mesh>
      {[-0.3, -0.15, 0, 0.15, 0.3].map((x) => (
        <mesh key={x} position={[x, 0.5, 2.055]} material={m.steel}>
          <boxGeometry args={[0.05, 0.38, 0.02]} />
        </mesh>
      ))}

      {/* Faros redondos */}
      <mesh ref={part("headlightL")} geometry={lampGeo} position={[-0.7, 0.55, 2.05]} material={m.headlight} />
      <mesh ref={part("headlightR")} geometry={lampGeo} position={[0.7, 0.55, 2.05]} material={m.headlight} />

      {/* Defensa delantera tubular con faros auxiliares */}
      <group ref={part("bumperFront")} position={[0, 0.18, 2.18]}>
        <RoundedBox args={[2.1, 0.3, 0.3]} radius={0.06} smoothness={2} material={m.trim} castShadow />
        {[-0.55, 0.55].map((x) => (
          <mesh key={x} position={[x, 0.32, 0.05]} material={m.steel}>
            <boxGeometry args={[0.08, 0.5, 0.08]} />
          </mesh>
        ))}
        <mesh position={[0, 0.56, 0.05]} material={m.steel}>
          <boxGeometry args={[1.18, 0.07, 0.07]} />
        </mesh>
        {[-0.3, 0.3].map((x) => (
          <mesh key={x} geometry={auxLampGeo} position={[x, 0.56, 0.12]} material={m.headlight} />
        ))}
        {/* Placa de protección */}
        <mesh position={[0, -0.2, -0.15]} rotation-x={0.4} material={m.steel}>
          <boxGeometry args={[1.3, 0.05, 0.4]} />
        </mesh>
      </group>

      {/* Salpicaderas sobre las llantas */}
      {[
        [-1, 1.33],
        [1, 1.33],
        [-1, -1.28],
        [1, -1.28],
      ].map(([x, z]) => (
        <mesh key={`${x}${z}`} position={[x! * 1.0, 0.36, z!]} material={m.trim} castShadow>
          <boxGeometry args={[0.24, 0.14, 1.32]} />
        </mesh>
      ))}

      {/* Estribos laterales */}
      {[-1.05, 1.05].map((x) => (
        <mesh key={x} position={[x, 0.02, 0.02]} material={m.steel}>
          <boxGeometry args={[0.24, 0.06, 1.25]} />
        </mesh>
      ))}

      {/* Snorkel (toma de aire elevada) */}
      <group position={[1.02, 0, 0.9]}>
        <mesh position={[0, 1.02, 0]} material={m.trim}>
          <boxGeometry args={[0.1, 0.9, 0.12]} />
        </mesh>
        <mesh position={[0, 1.5, 0.05]} material={m.trim}>
          <boxGeometry args={[0.12, 0.12, 0.24]} />
        </mesh>
      </group>

      {/* Luces traseras verticales */}
      <mesh ref={part("taillightL")} position={[-0.86, 0.58, -2.03]} material={m.taillight}>
        <boxGeometry args={[0.16, 0.36, 0.05]} />
      </mesh>
      <mesh ref={part("taillightR")} position={[0.86, 0.58, -2.03]} material={m.taillight}>
        <boxGeometry args={[0.16, 0.36, 0.05]} />
      </mesh>

      {/* Defensa trasera con gancho de remolque */}
      <group ref={part("bumperRear")} position={[0, 0.18, -2.1]}>
        <RoundedBox args={[2.04, 0.28, 0.28]} radius={0.06} smoothness={2} material={m.trim} castShadow />
        <mesh position={[0, -0.04, -0.22]} rotation-x={Math.PI / 2} material={m.steel}>
          <torusGeometry args={[0.08, 0.025, 6, 12]} />
        </mesh>
      </group>

      {/* Llanta de refacción en la puerta trasera */}
      <group ref={part("spoiler")} position={[0, 0.95, -2.2]}>
        <mesh geometry={spareTireGeo} material={m.tire} castShadow />
        <mesh geometry={spareRimGeo} material={m.rim} />
      </group>

      {/* Espejos */}
      {(["mirrorL", "mirrorR"] as const).map((name) => {
        const s = name === "mirrorL" ? -1 : 1;
        return (
          <group key={name} ref={part(name)} position={[s * 1.04, 1.02, 0.66]}>
            <mesh material={m.trim} castShadow>
              <boxGeometry args={[0.2, 0.2, 0.12]} />
            </mesh>
            <mesh position={[s * 0.02, 0, -0.065]} material={m.chrome}>
              <boxGeometry args={[0.15, 0.15, 0.01]} />
            </mesh>
          </group>
        );
      })}

      {/* Escape lateral */}
      <mesh position={[-0.7, 0.05, -2.15]} rotation={[Math.PI / 2, 0, 0]} material={m.chrome}>
        <cylinderGeometry args={[0.07, 0.07, 0.22, 10]} />
      </mesh>
    </group>
  );
}

// Llanta todoterreno: perfil poligonal (tacos) + aro beadlock + rin oscuro.
const tireGeo = new CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, WHEEL_WIDTH, 14).rotateZ(Math.PI / 2);
const treadGeo = new CylinderGeometry(WHEEL_RADIUS * 1.02, WHEEL_RADIUS * 1.02, WHEEL_WIDTH * 0.62, 7).rotateZ(Math.PI / 2);
const rimGeo = new CylinderGeometry(WHEEL_RADIUS * 0.56, WHEEL_RADIUS * 0.56, WHEEL_WIDTH + 0.02, 8).rotateZ(Math.PI / 2);
const beadGeo = new TorusGeometry(WHEEL_RADIUS * 0.56, 0.03, 6, 16).rotateY(Math.PI / 2);
const hubGeo = new CylinderGeometry(0.1, 0.1, WHEEL_WIDTH + 0.06, 6).rotateZ(Math.PI / 2);

/**
 * Rueda: el grupo exterior gira con la dirección (eje Y) y el interior rueda (eje X).
 */
export const Wheel = forwardRef<Group, { m: CarMaterials }>(function Wheel({ m }, ref) {
  return (
    <group ref={ref}>
      <group name="spin">
        <mesh geometry={tireGeo} material={m.tire} castShadow />
        {/* Tacos: un heptágono girado da el contorno "dentado" típico de llanta off-road */}
        <mesh geometry={treadGeo} material={m.tire} rotation-x={Math.PI / 7} />
        <mesh geometry={rimGeo} material={m.rim} />
        {[-1, 1].map((s) => (
          <mesh key={s} geometry={beadGeo} material={m.steel} position={[s * (WHEEL_WIDTH / 2 + 0.012), 0, 0]} />
        ))}
        <mesh geometry={hubGeo} material={m.chrome} />
      </group>
    </group>
  );
});
