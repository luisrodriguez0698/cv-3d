"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { Group, MeshStandardMaterial, RepeatWrapping } from "three";
import { GARAGE, MAILBOX, yawTo } from "@/lib/zones";
import { checkerTexture } from "@/lib/canvasTexture";
import { cv } from "@/data/cv";
import { useGame } from "@/store/useGame";
import { FONT } from "../Props";

/** Buzón y garaje (dentro de <Physics>). */
export function ContactLabColliders() {
  return (
    <>
      <RigidBody type="fixed" colliders={false} position={[MAILBOX.position[0], 0, MAILBOX.position[1]]} rotation={[0, MAILBOX.yaw, 0]}>
        <CuboidCollider args={[0.35, 1.6, 0.35]} position={[0, 1.6, 0]} />
        <CuboidCollider args={[1.4, 1.3, 2]} position={[0, 4.4, 0]} />
      </RigidBody>
      <RigidBody type="fixed" colliders={false} position={[GARAGE.position[0], 0, GARAGE.position[1]]} rotation={[0, GARAGE.yaw, 0]}>
        <CuboidCollider args={[6, 3.2, 4.5]} position={[0, 3.2, 0]} />
      </RigidBody>
    </>
  );
}

function Mailbox() {
  const flag = useRef<Group>(null);
  useFrame((_, dt) => {
    // La bandera se levanta cuando estás en la zona.
    const up = useGame.getState().currentZone === "contacto";
    if (flag.current) flag.current.rotation.x += ((up ? 0 : Math.PI / 2) - flag.current.rotation.x) * Math.min(1, dt * 4);
  });
  const { profile } = cv;
  return (
    <group position={[MAILBOX.position[0], 0, MAILBOX.position[1]]} rotation-y={MAILBOX.yaw}>
      <mesh position={[0, 1.6, 0]} castShadow>
        <boxGeometry args={[0.6, 3.2, 0.6]} />
        <meshStandardMaterial color="#6b4a33" roughness={0.9} />
      </mesh>
      {/* Cuerpo con techo redondeado */}
      <mesh position={[0, 4.1, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.6, 1.8, 4]} />
        <meshStandardMaterial color="#4f8cff" roughness={0.35} metalness={0.2} />
      </mesh>
      <mesh position={[0, 5, 0]} rotation-x={Math.PI / 2} castShadow>
        <cylinderGeometry args={[1.3, 1.3, 4, 20, 1, false, 0, Math.PI]} />
        <meshStandardMaterial color="#4f8cff" roughness={0.35} metalness={0.2} />
      </mesh>
      {/* Puerta frontal */}
      <mesh position={[0, 4.4, 2.01]}>
        <circleGeometry args={[1.15, 20]} />
        <meshStandardMaterial color="#2f5fc4" roughness={0.4} />
      </mesh>
      <mesh position={[0, 4.6, 2.05]}>
        <boxGeometry args={[0.5, 0.15, 0.1]} />
        <meshStandardMaterial color="#ffd23f" metalness={0.6} roughness={0.3} />
      </mesh>
      {/* Bandera */}
      <group ref={flag} position={[1.4, 4.2, -0.8]}>
        <mesh position={[0, 0.9, 0]}>
          <boxGeometry args={[0.1, 1.8, 0.1]} />
          <meshStandardMaterial color="#d9dde5" metalness={0.7} roughness={0.3} />
        </mesh>
        <mesh position={[0, 1.55, 0.4]}>
          <boxGeometry args={[0.08, 0.6, 0.8]} />
          <meshStandardMaterial color="#ff3b3b" emissive="#ff2020" emissiveIntensity={0.6} />
        </mesh>
      </group>
      <Text font={FONT} fontSize={0.42} position={[0, 4.05, 2.1]} color="#ffffff" anchorX="center" anchorY="middle">
        CONTACTO
      </Text>
      <Text font={FONT} fontSize={0.36} position={[0, 0.9, 0.32]} color="#ffffff" anchorX="center" anchorY="middle" outlineWidth={0.02} outlineColor="#120f1d">
        {profile.email}
      </Text>
    </group>
  );
}

/** Línea de meta a cuadros a la entrada de la zona. */
function FinishLine() {
  const material = useMemo(() => {
    const tex = checkerTexture();
    tex.wrapS = RepeatWrapping;
    tex.repeat.set(1, 1);
    return new MeshStandardMaterial({ map: tex, roughness: 0.6 });
  }, []);
  const [x, z] = MAILBOX.finishLine;
  const yaw = yawTo(MAILBOX.finishLine, MAILBOX.position);
  return (
    <group position={[x, 0, z]} rotation-y={yaw}>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.07, 0]} material={material} receiveShadow>
        <planeGeometry args={[14, 3.5]} />
      </mesh>
      <Text font={FONT} fontSize={1.2} position={[0, 0.1, -3.2]} rotation={[-Math.PI / 2, 0, Math.PI]} color="#ffffff" anchorX="center" anchorY="middle" outlineWidth={0.05} outlineColor="#ffb020">
        META
      </Text>
    </group>
  );
}

function Garage() {
  return (
    <group position={[GARAGE.position[0], 0, GARAGE.position[1]]} rotation-y={GARAGE.yaw}>
      <mesh position={[0, 3.2, 0]} castShadow receiveShadow>
        <boxGeometry args={[12, 6.4, 9]} />
        <meshStandardMaterial color="#d6e4ea" roughness={0.7} />
      </mesh>
      <mesh position={[0, 6.7, 0]} castShadow>
        <boxGeometry args={[12.6, 0.6, 9.6]} />
        <meshStandardMaterial color="#18c1d6" roughness={0.5} />
      </mesh>
      {/* Puerta enrollable con franjas */}
      {Array.from({ length: 7 }, (_, i) => (
        <mesh key={i} position={[0, 0.4 + i * 0.62, 4.52]}>
          <boxGeometry args={[7, 0.56, 0.06]} />
          <meshStandardMaterial color={i % 2 ? "#a9b8c0" : "#c3d0d6"} metalness={0.5} roughness={0.4} />
        </mesh>
      ))}
      <mesh position={[0, 5.2, 4.53]}>
        <boxGeometry args={[7.6, 0.15, 0.08]} />
        <meshStandardMaterial color="#18c1d6" emissive="#18c1d6" emissiveIntensity={3} toneMapped={false} />
      </mesh>
      <Text font={FONT} fontSize={0.9} position={[0, 5.85, 4.56]} color="#120f1d" anchorX="center" anchorY="middle">
        LABORATORIO
      </Text>
      <Text font={FONT} fontSize={0.38} position={[-4.9, 2.4, 4.56]} maxWidth={2.2} textAlign="center" color="#18a5b8" anchorX="center" anchorY="middle">
        {"Demos\nen vivo\n· Pulsa E ·"}
      </Text>
    </group>
  );
}

export function ContactLabVisuals() {
  return (
    <>
      <Mailbox />
      <FinishLine />
      <Garage />
    </>
  );
}
