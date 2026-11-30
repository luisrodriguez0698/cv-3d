"use client";

import { forwardRef, useMemo } from "react";
import { RoundedBox } from "@react-three/drei";
import { CylinderGeometry, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D } from "three";

export const WHEEL_RADIUS = 0.42;
export const WHEEL_WIDTH = 0.34;
export const PAINT_COLOR = "#ff5a4e";

/** Materiales del coche: compartidos para que el coche tenga pocas draw calls. */
export function useCarMaterials(color = PAINT_COLOR) {
  return useMemo(
    () => ({
      paint: new MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 }),
      accent: new MeshPhysicalMaterial({ color: "#fff6ea", roughness: 0.4, clearcoat: 0.6 }),
      glass: new MeshPhysicalMaterial({ color: "#1b2536", roughness: 0.05, metalness: 0.7, clearcoat: 1 }),
      trim: new MeshStandardMaterial({ color: "#22202b", roughness: 0.7 }),
      chrome: new MeshStandardMaterial({ color: "#c9ccd3", roughness: 0.25, metalness: 0.9 }),
      tire: new MeshStandardMaterial({ color: "#1a1a1f", roughness: 0.9 }),
      rim: new MeshStandardMaterial({ color: "#e8e3da", roughness: 0.35, metalness: 0.6 }),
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
  | "spoiler"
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
  bumperFront: { region: "front", threshold: 22, detach: true, mass: 8 },
  hood: { region: "front", threshold: 55, detach: true, mass: 12 },
  taillightL: { region: "rear", threshold: 10, detach: false, mass: 1 },
  taillightR: { region: "rear", threshold: 10, detach: false, mass: 1 },
  bumperRear: { region: "rear", threshold: 22, detach: true, mass: 8 },
  spoiler: { region: "rear", threshold: 35, detach: true, mass: 6 },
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

/** Carrocería low-poly estilizada. El frente del coche apunta a +Z. */
export function CarBody({ m, parts, dents }: CarBodyProps) {
  const part = (name: PartName) => (el: Object3D | null) => void (parts[name] = el);
  const dent = (el: Mesh | null) => {
    if (el && !dents.includes(el)) dents.push(el);
  };

  return (
    <group>
      {/* Chasis (abollable) */}
      <RoundedBox ref={dent} args={[1.9, 0.55, 4.0]} radius={0.18} smoothness={3} position={[0, 0.2, 0]} material={m.paint} castShadow receiveShadow />
      {/* Cabina de cristal (abollable) */}
      <RoundedBox ref={dent} args={[1.62, 0.6, 1.95]} radius={0.2} smoothness={3} position={[0, 0.74, -0.25]} material={m.glass} castShadow />
      {/* Techo (abollable) */}
      <RoundedBox ref={dent} args={[1.5, 0.1, 1.45]} radius={0.05} smoothness={2} position={[0, 1.06, -0.3]} material={m.paint} castShadow />

      {/* Capó con franjas: se suelta en choques frontales fuertes */}
      <group ref={part("hood")} position={[0, 0.5, 1.15]}>
        <RoundedBox ref={dent} args={[1.75, 0.18, 1.3]} radius={0.08} smoothness={2} material={m.paint} castShadow />
        <mesh position={[-0.22, 0.1, 0]} material={m.accent}>
          <boxGeometry args={[0.16, 0.01, 1.28]} />
        </mesh>
        <mesh position={[0.22, 0.1, 0]} material={m.accent}>
          <boxGeometry args={[0.16, 0.01, 1.28]} />
        </mesh>
      </group>

      {/* Parachoques */}
      <group ref={part("bumperFront")} position={[0, 0.02, 2.0]}>
        <RoundedBox args={[1.96, 0.22, 0.3]} radius={0.08} smoothness={2} material={m.trim} castShadow />
      </group>
      <group ref={part("bumperRear")} position={[0, 0.02, -2.0]}>
        <RoundedBox args={[1.96, 0.22, 0.3]} radius={0.08} smoothness={2} material={m.trim} castShadow />
      </group>

      {/* Faros y luces traseras */}
      <mesh ref={part("headlightL")} position={[-0.62, 0.32, 2.01]} material={m.headlight}>
        <boxGeometry args={[0.42, 0.16, 0.05]} />
      </mesh>
      <mesh ref={part("headlightR")} position={[0.62, 0.32, 2.01]} material={m.headlight}>
        <boxGeometry args={[0.42, 0.16, 0.05]} />
      </mesh>
      <mesh ref={part("taillightL")} position={[-0.62, 0.34, -2.01]} material={m.taillight}>
        <boxGeometry args={[0.46, 0.13, 0.05]} />
      </mesh>
      <mesh ref={part("taillightR")} position={[0.62, 0.34, -2.01]} material={m.taillight}>
        <boxGeometry args={[0.46, 0.13, 0.05]} />
      </mesh>

      {/* Alerón */}
      <group ref={part("spoiler")} position={[0, 0.78, -1.82]}>
        <mesh position={[0, 0.1, 0]} material={m.paint} castShadow>
          <boxGeometry args={[1.8, 0.07, 0.38]} />
        </mesh>
        <mesh position={[-0.6, -0.11, 0]} material={m.trim}>
          <boxGeometry args={[0.08, 0.36, 0.14]} />
        </mesh>
        <mesh position={[0.6, -0.11, 0]} material={m.trim}>
          <boxGeometry args={[0.08, 0.36, 0.14]} />
        </mesh>
      </group>

      {/* Espejos */}
      {(["mirrorL", "mirrorR"] as const).map((name) => {
        const s = name === "mirrorL" ? -1 : 1;
        return (
          <group key={name} ref={part(name)} position={[s * 0.98, 0.72, 0.62]}>
            <mesh material={m.paint} castShadow>
              <boxGeometry args={[0.22, 0.16, 0.12]} />
            </mesh>
            <mesh position={[s * 0.02, 0, -0.065]} material={m.chrome}>
              <boxGeometry args={[0.16, 0.11, 0.01]} />
            </mesh>
          </group>
        );
      })}

      {/* Escapes */}
      <mesh position={[0.5, -0.04, -2.12]} rotation={[Math.PI / 2, 0, 0]} material={m.chrome}>
        <cylinderGeometry args={[0.07, 0.07, 0.2, 10]} />
      </mesh>
      <mesh position={[0.7, -0.04, -2.12]} rotation={[Math.PI / 2, 0, 0]} material={m.chrome}>
        <cylinderGeometry args={[0.07, 0.07, 0.2, 10]} />
      </mesh>
    </group>
  );
}

const tireGeo = new CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, WHEEL_WIDTH, 18).rotateZ(Math.PI / 2);
const rimGeo = new CylinderGeometry(WHEEL_RADIUS * 0.6, WHEEL_RADIUS * 0.6, WHEEL_WIDTH + 0.02, 8).rotateZ(Math.PI / 2);
const hubGeo = new CylinderGeometry(0.08, 0.08, WHEEL_WIDTH + 0.06, 6).rotateZ(Math.PI / 2);

/**
 * Rueda: el grupo exterior gira con la dirección (eje Y) y el interior rueda (eje X).
 */
export const Wheel = forwardRef<Group, { m: CarMaterials }>(function Wheel({ m }, ref) {
  return (
    <group ref={ref}>
      <group name="spin">
        <mesh geometry={tireGeo} material={m.tire} castShadow />
        <mesh geometry={rimGeo} material={m.rim} />
        <mesh geometry={hubGeo} material={m.trim} />
      </group>
    </group>
  );
});
