"use client";

import { Suspense, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Float, Text } from "@react-three/drei";
import { ConvexHullCollider, CuboidCollider, CylinderCollider, RigidBody } from "@react-three/rapier";
import { AdditiveBlending, Group, Vector3 } from "three";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import { RAMPS, RING_RADIUS, ROAD_WIDTH, ZONES, ZONE_PAD_RADIUS, type Zone } from "@/lib/world";
import { cv } from "@/data/cv";
import Portrait from "./Portrait";

export const FONT = "/fonts/fredoka-latin-700-normal.woff";
const FONT_SEMI = "/fonts/fredoka-latin-600-normal.woff";

// ── Rampas ──────────────────────────────────────────────────────

function rampPoints(w: number, l: number, tilt: number) {
  const h = Math.tan(tilt) * l;
  const hw = w / 2;
  const hl = l / 2;
  return [
    new Vector3(-hw, 0, -hl),
    new Vector3(hw, 0, -hl),
    new Vector3(-hw, 0, hl),
    new Vector3(hw, 0, hl),
    new Vector3(-hw, h, hl),
    new Vector3(hw, h, hl),
  ];
}

/** Rampas con colisión convexa exacta (dentro de <Physics>). */
export function Ramps() {
  const ramps = useMemo(
    () =>
      RAMPS.map((r) => {
        const pts = rampPoints(r.size[0], r.size[1], r.tilt);
        return {
          ...r,
          geometry: new ConvexGeometry(pts),
          vertices: new Float32Array(pts.flatMap((p) => [p.x, p.y, p.z])),
          height: pts[4]!.y,
        };
      }),
    [],
  );

  return (
    <>
      {ramps.map((r, i) => (
        <RigidBody key={i} type="fixed" colliders={false} position={[r.position[0], 0, r.position[1]]} rotation={[0, r.yaw, 0]}>
          <ConvexHullCollider args={[r.vertices]} friction={0.8} />
          <mesh geometry={r.geometry} castShadow receiveShadow>
            <meshStandardMaterial color="#ffb020" flatShading roughness={0.6} />
          </mesh>
          {/* Franjas en la cara inclinada */}
          {[-0.3, 0, 0.3].map((t) => (
            <mesh
              key={t}
              position={[t * r.size[0], r.height / 2 + 0.03, 0]}
              rotation={[-Math.PI / 2 - r.tilt, 0, 0]}
            >
              <planeGeometry args={[0.35, r.size[1] / Math.cos(r.tilt) - 0.4]} />
              <meshStandardMaterial color="#2a2638" roughness={0.8} />
            </mesh>
          ))}
        </RigidBody>
      ))}
    </>
  );
}

// ── Zonas ───────────────────────────────────────────────────────

const ARCH_RADIUS = RING_RADIUS - 12;
const ARCH_HALF = ROAD_WIDTH / 2 + 1.4;

function archTransform(zone: Zone) {
  const a = (zone.angle * Math.PI) / 180;
  return {
    position: [Math.cos(a) * ARCH_RADIUS, 0, Math.sin(a) * ARCH_RADIUS] as [number, number, number],
    // El cartel mira hacia la plaza (el conductor llega desde el centro).
    yaw: Math.atan2(-Math.cos(a), -Math.sin(a)),
  };
}

/** Colisiones de los postes de los arcos (dentro de <Physics>). */
export function ZoneColliders() {
  return (
    <>
      {ZONES.map((z) => {
        const t = archTransform(z);
        return (
          <RigidBody key={z.id} type="fixed" colliders={false} position={t.position} rotation={[0, t.yaw, 0]}>
            <CuboidCollider args={[0.45, 4, 0.45]} position={[-ARCH_HALF, 4, 0]} />
            <CuboidCollider args={[0.45, 4, 0.45]} position={[ARCH_HALF, 4, 0]} />
          </RigidBody>
        );
      })}
      {/* Poste de señales de la plaza */}
      <RigidBody type="fixed" colliders={false} position={[9, 0, -9]}>
        <CylinderCollider args={[3, 0.3]} position={[0, 3, 0]} />
      </RigidBody>
    </>
  );
}

function Beacon({ zone }: { zone: Zone }) {
  const icon = useRef<Group>(null);
  useFrame((state) => {
    if (icon.current) icon.current.rotation.y = state.clock.elapsedTime * 0.8;
  });
  return (
    <group position={[zone.position[0], 0, zone.position[1]]}>
      {/* Plataforma de la zona */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.02, 0]} receiveShadow>
        <circleGeometry args={[ZONE_PAD_RADIUS, 48]} />
        <meshStandardMaterial color={zone.color} roughness={0.9} transparent opacity={0.28} depthWrite={false} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.03, 0]}>
        <ringGeometry args={[ZONE_PAD_RADIUS - 0.7, ZONE_PAD_RADIUS, 64]} />
        <meshStandardMaterial color={zone.color} roughness={0.7} />
      </mesh>
      {/* Columna de luz visible desde lejos */}
      <mesh position={[0, 30, 0]}>
        <cylinderGeometry args={[1.4, 2.2, 60, 16, 1, true]} />
        <meshBasicMaterial color={zone.color} transparent opacity={0.16} blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      {/* Icono flotante */}
      <Float speed={2} floatIntensity={1.5} rotationIntensity={0}>
        <group ref={icon} position={[0, 9, 0]}>
          <mesh castShadow>
            <octahedronGeometry args={[2, 0]} />
            <meshStandardMaterial color={zone.color} emissive={zone.color} emissiveIntensity={1.6} flatShading toneMapped={false} />
          </mesh>
        </group>
      </Float>
    </group>
  );
}

function Arch({ zone }: { zone: Zone }) {
  const t = archTransform(zone);
  return (
    <group position={t.position} rotation-y={t.yaw}>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * ARCH_HALF, 4, 0]} castShadow>
          <boxGeometry args={[0.9, 8, 0.9]} />
          <meshStandardMaterial color="#2c2838" roughness={0.7} />
        </mesh>
      ))}
      <mesh position={[0, 8.6, 0]} castShadow>
        <boxGeometry args={[ARCH_HALF * 2 + 2.4, 2.4, 0.6]} />
        <meshStandardMaterial color={zone.color} roughness={0.45} />
      </mesh>
      <Text font={FONT} fontSize={1.45} position={[0, 8.6, 0.34]} color="#ffffff" anchorX="center" anchorY="middle" outlineWidth={0.04} outlineColor="#000000" outlineOpacity={0.2}>
        {zone.name.toUpperCase()}
      </Text>
      <Text font={FONT} fontSize={1.45} position={[0, 8.6, -0.34]} rotation-y={Math.PI} color="#ffffff" anchorX="center" anchorY="middle">
        {zone.name.toUpperCase()}
      </Text>
    </group>
  );
}

/** Poste con flechas hacia cada zona. */
function Signpost() {
  return (
    <group position={[9, 0, -9]}>
      <mesh position={[0, 3, 0]} castShadow>
        <cylinderGeometry args={[0.18, 0.24, 6, 8]} />
        <meshStandardMaterial color="#5a3d2b" roughness={0.9} />
      </mesh>
      {ZONES.map((z, i) => {
        const dx = z.position[0] - 9;
        const dz = z.position[1] + 9;
        const yaw = Math.atan2(dx, dz) - Math.PI / 2;
        return (
          <group key={z.id} position={[0, 5.4 - i * 0.62, 0]} rotation-y={yaw}>
            <mesh position={[1.45, 0, 0]} castShadow>
              <boxGeometry args={[2.7, 0.5, 0.1]} />
              <meshStandardMaterial color={z.color} roughness={0.6} />
            </mesh>
            <Text font={FONT_SEMI} fontSize={0.28} position={[1.4, 0, 0.06]} color="#fff" anchorX="center" anchorY="middle">
              {z.name}
            </Text>
            <Text font={FONT_SEMI} fontSize={0.28} position={[1.4, 0, -0.06]} rotation-y={Math.PI} color="#fff" anchorX="center" anchorY="middle">
              {z.name}
            </Text>
          </group>
        );
      })}
    </group>
  );
}

/** Título flotante sobre la plaza, con mi foto a la izquierda del nombre. */
function Welcome() {
  const { profile } = cv;
  // Medio ancho real del nombre (lo da el texto al maquetarse) para pegar la foto a su izquierda.
  const [half, setHalf] = useState(11);
  const R = 1.75;
  return (
    <Float speed={1.4} floatIntensity={0.6} rotationIntensity={0}>
      <group position={[0, 7.5, -15]}>
        <Portrait radius={R} position={[-half - R - 0.8, 0.6, 0]} />
        <Text
          font={FONT}
          fontSize={2.6}
          color="#ffffff"
          anchorX="center"
          anchorY="bottom"
          outlineWidth={0.08}
          outlineColor="#ff6b5b"
          onSync={(t: { textRenderInfo?: { blockBounds: number[] } }) => {
            const bb = t.textRenderInfo?.blockBounds;
            if (bb) setHalf((bb[2]! - bb[0]!) / 2);
          }}
        >
          {profile.shortName.toUpperCase()}
        </Text>
        <Text font={FONT_SEMI} fontSize={0.9} position={[0, -0.6, 0]} color="#2a2638" anchorX="center" anchorY="top">
          {profile.headline}
        </Text>
      </group>
    </Float>
  );
}

/** Todo lo visual de las zonas. Los textos van en su propio Suspense, fuera de <Physics>. */
export function ZoneVisuals() {
  return (
    <>
      {ZONES.map((z) => (
        <Beacon key={z.id} zone={z} />
      ))}
      <Suspense fallback={null}>
        {ZONES.map((z) => (
          <Arch key={z.id} zone={z} />
        ))}
        <Signpost />
        <Welcome />
      </Suspense>
    </>
  );
}
