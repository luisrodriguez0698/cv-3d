"use client";

import { Float, Text } from "@react-three/drei";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { MILESTONES, TIMELINE_PODIUM } from "@/lib/zones";
import { cv, type Milestone } from "@/data/cv";
import { FONT } from "../Props";
import Portrait from "../Portrait";

export const KIND_COLOR: Record<Milestone["kind"], string> = {
  estudios: "#c86bff",
  trabajo: "#4f8cff",
  curso: "#22c38e",
  hito: "#ffb020",
};

export const KIND_LABEL: Record<Milestone["kind"], string> = {
  estudios: "Estudios",
  trabajo: "Trabajo",
  curso: "Curso",
  hito: "Hito",
};

/** Pilares de los hitos y podio (dentro de <Physics>). */
export function TimelineColliders() {
  return (
    <>
      {MILESTONES.map((m, i) => (
        <RigidBody key={i} type="fixed" colliders={false} position={[m.position[0], 0, m.position[1]]} rotation={[0, m.yaw, 0]}>
          <CuboidCollider args={[0.8, 2.6, 0.8]} position={[0, 2.6, 0]} />
        </RigidBody>
      ))}
      <RigidBody type="fixed" colliders={false} position={[TIMELINE_PODIUM.position[0], 0, TIMELINE_PODIUM.position[1]]} rotation={[0, TIMELINE_PODIUM.yaw, 0]}>
        <CuboidCollider args={[3.2, 0.9, 2]} position={[0, 0.9, 0]} />
      </RigidBody>
    </>
  );
}

function Pillar({ m }: { m: (typeof MILESTONES)[number] }) {
  const color = KIND_COLOR[m.milestone.kind];
  const title = m.milestone.title.replace(/^TODO\s*·\s*/, "");
  return (
    <group position={[m.position[0], 0, m.position[1]]} rotation-y={m.yaw}>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.04, 0]} receiveShadow>
        <circleGeometry args={[2.4, 24]} />
        <meshStandardMaterial color={color} transparent opacity={0.35} depthWrite={false} />
      </mesh>
      <mesh position={[0, 2.5, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.5, 5, 1.5]} />
        <meshStandardMaterial color={color} roughness={0.5} flatShading />
      </mesh>
      <mesh position={[0, 5.15, 0]} castShadow>
        <coneGeometry args={[1.1, 0.8, 4]} />
        <meshStandardMaterial color="#fff6ea" flatShading />
      </mesh>
      {/* Año grande sobre el pilar, mirando a la carretera */}
      <Float speed={1.6} floatIntensity={0.5} rotationIntensity={0}>
        <Text font={FONT} fontSize={1.7} position={[0, 7, 0]} color="#ffffff" anchorX="center" anchorY="middle" outlineWidth={0.07} outlineColor={color}>
          {String(m.milestone.year)}
        </Text>
      </Float>
      <Text font={FONT} fontSize={0.42} maxWidth={5.5} textAlign="center" position={[0, 3.2, 0.78]} color="#ffffff" anchorX="center" anchorY="middle">
        {title}
      </Text>
      <Text font={FONT} fontSize={0.3} position={[0, 1.6, 0.78]} color="#ffffffcc" anchorX="center" anchorY="middle">
        {KIND_LABEL[m.milestone.kind].toUpperCase()}
      </Text>
    </group>
  );
}

function Podium() {
  const { education } = cv.profile;
  return (
    <group position={[TIMELINE_PODIUM.position[0], 0, TIMELINE_PODIUM.position[1]]} rotation-y={TIMELINE_PODIUM.yaw}>
      {[
        [0, 1.8, 2.2, "#c86bff"],
        [-2.2, 1.2, 2.2, "#4f8cff"],
        [2.2, 0.8, 2.2, "#22c38e"],
      ].map(([x, h, w, c], i) => (
        <mesh key={i} position={[x as number, (h as number) / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[w as number, h as number, 3.6]} />
          <meshStandardMaterial color={c as string} roughness={0.5} />
        </mesh>
      ))}
      {/* Birrete de graduación */}
      <Float speed={2} floatIntensity={1} rotationIntensity={0.4}>
        <group position={[0, 3.6, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.7, 0.8, 0.6, 8]} />
            <meshStandardMaterial color="#1e1a2c" />
          </mesh>
          <mesh position={[0, 0.35, 0]} rotation-y={Math.PI / 4} castShadow>
            <boxGeometry args={[2.2, 0.12, 2.2]} />
            <meshStandardMaterial color="#1e1a2c" />
          </mesh>
          <mesh position={[0.9, 0, 0.9]}>
            <sphereGeometry args={[0.14, 8, 6]} />
            <meshStandardMaterial color="#ffb020" emissive="#ffb020" emissiveIntensity={1.2} toneMapped={false} />
          </mesh>
        </group>
      </Float>
      <Text font={FONT} fontSize={0.5} position={[0, 1.2, 1.82]} color="#ffffff" anchorX="center" anchorY="middle">
        FORMACIÓN
      </Text>
      {/* Mi foto flotando a un lado del podio (encima queda el rombo de la zona). Alta: el coche pasa por debajo. */}
      <Float speed={1.2} floatIntensity={0.4} rotationIntensity={0}>
        <Portrait radius={1.4} color="#c86bff" position={[5.2, 4.4, 0]} />
      </Float>
      <Text font={FONT} fontSize={0.34} maxWidth={6} textAlign="center" position={[0, 6, 0]} color="#2a2638" anchorX="center" anchorY="middle">
        {`${education.degree}\n${education.school}`}
      </Text>
    </group>
  );
}

export function TimelineVisuals() {
  return (
    <>
      {MILESTONES.map((m, i) => (
        <Pillar key={i} m={m} />
      ))}
      <Podium />
    </>
  );
}
