"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { Color, Mesh, MeshStandardMaterial } from "three";
import { BUILDINGS } from "@/lib/zones";
import { windowsTexture } from "@/lib/canvasTexture";
import { FONT } from "../Props";

const SIZE = 7;

/** Volumen de cada edificio (dentro de <Physics>). */
export function ExperienceColliders() {
  return (
    <>
      {BUILDINGS.map((b) => (
        <RigidBody key={b.job.id} type="fixed" colliders={false} position={[b.position[0], 0, b.position[1]]} rotation={[0, b.yaw, 0]}>
          <CuboidCollider args={[SIZE / 2, b.height / 2, SIZE / 2]} position={[0, b.height / 2, 0]} />
        </RigidBody>
      ))}
    </>
  );
}

function Building({ b }: { b: (typeof BUILDINGS)[number] }) {
  const { job, height } = b;
  const current = job.end === null;
  const beacon = useRef<Mesh>(null);

  const materials = useMemo(() => {
    const rows = Math.max(3, Math.round(height / 2.2));
    const windows = windowsTexture(4, rows, "#ffe7a8");
    const base = new Color(job.color);
    const side = new MeshStandardMaterial({ color: base, roughness: 0.55, emissive: "#ffffff", emissiveMap: windows, emissiveIntensity: 0.9 });
    const roof = new MeshStandardMaterial({ color: base.clone().multiplyScalar(0.7), roughness: 0.8 });
    // Orden de caras de BoxGeometry: +x, -x, +y, -y, +z, -z
    return [side, side, roof, roof, side, side];
  }, [job.color, height]);

  useFrame((state) => {
    if (beacon.current) {
      const m = beacon.current.material as MeshStandardMaterial;
      m.emissiveIntensity = Math.sin(state.clock.elapsedTime * 4) > 0 ? 4 : 0.3;
    }
  });

  const dates = `${job.start} – ${job.end ?? "Actualidad"}`;

  return (
    <group position={[b.position[0], 0, b.position[1]]} rotation-y={b.yaw}>
      <mesh position={[0, height / 2, 0]} material={materials} castShadow receiveShadow>
        <boxGeometry args={[SIZE, height, SIZE]} />
      </mesh>
      {/* Base y puerta */}
      <mesh position={[0, 0.6, SIZE / 2 + 0.2]} castShadow>
        <boxGeometry args={[SIZE + 0.4, 1.2, 0.4]} />
        <meshStandardMaterial color="#2c2838" roughness={0.7} />
      </mesh>
      <mesh position={[0, 1.4, SIZE / 2 + 0.02]}>
        <planeGeometry args={[1.8, 2.6]} />
        <meshStandardMaterial color="#1b1726" emissive="#ffd27a" emissiveIntensity={0.35} />
      </mesh>
      {/* Toldo */}
      <mesh position={[0, 3, SIZE / 2 + 0.7]} rotation-x={0.35} castShadow>
        <boxGeometry args={[3.2, 0.12, 1.5]} />
        <meshStandardMaterial color="#fff6ea" roughness={0.6} />
      </mesh>
      {/* Cartel en la fachada */}
      <mesh position={[0, 4.6, SIZE / 2 + 0.06]}>
        <planeGeometry args={[SIZE - 0.8, 1.7]} />
        <meshStandardMaterial color="#120f1d" roughness={0.6} />
      </mesh>
      <Text font={FONT} fontSize={0.95} maxWidth={SIZE - 1.2} position={[0, 4.85, SIZE / 2 + 0.1]} color="#ffffff" anchorX="center" anchorY="middle">
        {job.company}
      </Text>
      <Text font={FONT} fontSize={0.36} position={[0, 4.15, SIZE / 2 + 0.1]} color={job.color} anchorX="center" anchorY="middle">
        {dates}
      </Text>
      {/* Antena; la empresa actual tiene baliza parpadeante */}
      <mesh position={[1.8, height + 1.3, -1.5]}>
        <cylinderGeometry args={[0.06, 0.08, 2.6, 6]} />
        <meshStandardMaterial color="#d9dde5" metalness={0.8} roughness={0.3} />
      </mesh>
      {current && (
        <>
          <mesh ref={beacon} position={[1.8, height + 2.7, -1.5]}>
            <sphereGeometry args={[0.2, 10, 8]} />
            <meshStandardMaterial color="#ff3b3b" emissive="#ff2020" emissiveIntensity={4} toneMapped={false} />
          </mesh>
          <Text font={FONT} fontSize={0.6} position={[0, height + 0.8, SIZE / 2 - 0.4]} color="#ffb020" anchorX="center" anchorY="middle" outlineWidth={0.03} outlineColor="#120f1d">
            ★ ACTUAL
          </Text>
        </>
      )}
    </group>
  );
}

export function ExperienceVisuals() {
  return (
    <>
      {BUILDINGS.map((b) => (
        <Building key={b.job.id} b={b} />
      ))}
    </>
  );
}
