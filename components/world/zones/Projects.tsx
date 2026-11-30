"use client";

import { useEffect, useMemo } from "react";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { MeshStandardMaterial, SRGBColorSpace, TextureLoader } from "three";
import { BILLBOARDS } from "@/lib/zones";
import { billboardTexture } from "@/lib/canvasTexture";

const W = 7.2;
const H = 4.1;
const POST_H = 2.4;

/** Postes y panel de cada valla (dentro de <Physics>). */
export function ProjectsColliders() {
  return (
    <>
      {BILLBOARDS.map((b) => (
        <RigidBody key={b.project.id} type="fixed" colliders={false} position={[b.position[0], 0, b.position[1]]} rotation={[0, b.yaw, 0]}>
          <CuboidCollider args={[0.2, (POST_H + H) / 2, 0.2]} position={[-W / 2 + 0.6, (POST_H + H) / 2, 0]} />
          <CuboidCollider args={[0.2, (POST_H + H) / 2, 0.2]} position={[W / 2 - 0.6, (POST_H + H) / 2, 0]} />
          <CuboidCollider args={[W / 2, H / 2, 0.2]} position={[0, POST_H + H / 2, 0]} />
        </RigidBody>
      ))}
    </>
  );
}

function Billboard({ b }: { b: (typeof BILLBOARDS)[number] }) {
  const { project } = b;
  // Valla retroiluminada: la propia imagen se usa como emisiva.
  const face = useMemo(() => {
    const tex = billboardTexture({ title: project.title, description: project.description, tech: project.technologies, color: project.color, featured: project.featured });
    return new MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: "#ffffff", emissiveIntensity: 0.55, roughness: 0.6 });
  }, [project]);

  // Si el proyecto tiene imagen, sustituye la portada generada.
  useEffect(() => {
    const src = project.images[0];
    if (!src) return;
    let cancelled = false;
    new TextureLoader().load(src, (tex) => {
      if (cancelled) return;
      tex.colorSpace = SRGBColorSpace;
      face.map?.dispose();
      face.map = tex;
      face.emissiveMap = tex;
      face.needsUpdate = true;
    });
    return () => {
      cancelled = true;
    };
  }, [project.images, face]);

  useEffect(() => () => face.map?.dispose(), [face]);

  return (
    <group position={[b.position[0], 0, b.position[1]]} rotation-y={b.yaw} scale={b.scale}>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (W / 2 - 0.6), (POST_H + H) / 2, -0.05]} castShadow>
          <boxGeometry args={[0.32, POST_H + H, 0.32]} />
          <meshStandardMaterial color="#2c2838" roughness={0.6} metalness={0.4} />
        </mesh>
      ))}
      {/* Marco */}
      <mesh position={[0, POST_H + H / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[W, H, 0.3]} />
        <meshStandardMaterial color={project.color} roughness={0.5} />
      </mesh>
      {/* Cara con el contenido */}
      <mesh position={[0, POST_H + H / 2, 0.16]} material={face}>
        <planeGeometry args={[W - 0.4, H - 0.4]} />
      </mesh>
      {/* Barra de luz superior (bloom) */}
      <mesh position={[0, POST_H + H + 0.12, 0.25]}>
        <boxGeometry args={[W - 0.6, 0.1, 0.1]} />
        <meshStandardMaterial color="#fff6dc" emissive="#ffe2a0" emissiveIntensity={3} toneMapped={false} />
      </mesh>
      {project.featured && (
        <mesh position={[W / 2 - 0.2, POST_H + H + 0.4, 0.2]} rotation-z={0.3}>
          <octahedronGeometry args={[0.45, 0]} />
          <meshStandardMaterial color="#ffb020" emissive="#ffb020" emissiveIntensity={1.5} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}

export function ProjectsVisuals() {
  return (
    <>
      {BILLBOARDS.map((b) => (
        <Billboard key={b.project.id} b={b} />
      ))}
    </>
  );
}
