"use client";

import { useTexture } from "@react-three/drei";
import { SRGBColorSpace } from "three";
import { cv } from "@/data/cv";

/**
 * Mi foto de perfil en el mundo: un medallón redondo con marco de color. Se ilumina un poco
 * (emisivo) para que se distinga también de noche. Va dentro de un <Suspense> (carga la textura).
 */
export default function Portrait({ radius = 1.6, color = "#ff6b5b", position, rotationY = 0 }: { radius?: number; color?: string; position: [number, number, number]; rotationY?: number }) {
  const src = cv.profile.photo;
  if (!src) return null;
  return <PortraitInner src={src} radius={radius} color={color} position={position} rotationY={rotationY} />;
}

function PortraitInner({ src, radius, color, position, rotationY }: { src: string; radius: number; color: string; position: [number, number, number]; rotationY: number }) {
  const map = useTexture(src);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  const ring = radius * 0.12;
  return (
    <group position={position} rotation-y={rotationY}>
      {/* Marco (y la parte de atrás, del mismo color). */}
      <mesh rotation-x={Math.PI / 2} castShadow>
        <cylinderGeometry args={[radius + ring, radius + ring, 0.16, 40]} />
        <meshStandardMaterial color={color} roughness={0.5} />
      </mesh>
      <mesh position={[0, 0, 0.085]}>
        <circleGeometry args={[radius, 40]} />
        <meshStandardMaterial map={map} emissive="#ffffff" emissiveMap={map} emissiveIntensity={0.35} roughness={0.85} />
      </mesh>
    </group>
  );
}
