"use client";

import { Suspense, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { BufferAttribute, DoubleSide, Mesh, MeshStandardMaterial, PlaneGeometry } from "three";
import { LOOKOUT, TRAIL } from "@/lib/world";
import { LOOKOUT_HEIGHT, heightAt } from "@/lib/terrain";
import { FONT } from "./Props";

const [CX, CZ] = LOOKOUT.position;
const OUT = (() => {
  const l = Math.hypot(CX, CZ);
  return [CX / l, CZ / l] as const; // hacia el mar
})();
const OUT_ANGLE = Math.atan2(OUT[1], OUT[0]);
const RAIL_R = LOOKOUT.radius + 0.6;
const RAIL_SPAN = (95 * Math.PI) / 180;

const wood = new MeshStandardMaterial({ color: "#8a5a35", roughness: 0.9 });
const woodDark = new MeshStandardMaterial({ color: "#6d4527", roughness: 0.9 });
const metal = new MeshStandardMaterial({ color: "#3f8f86", roughness: 0.4, metalness: 0.6 });
const flagMat = new MeshStandardMaterial({ color: "#ff6b5b", roughness: 0.8, side: DoubleSide });

/** Punto alrededor de la cima: ángulo absoluto (rad) y radio. */
const around = (a: number, r: number): [number, number, number] => {
  const x = CX + Math.cos(a) * r;
  const z = CZ + Math.sin(a) * r;
  return [x, heightAt(x, z), z];
};
/** Rumbo (rotación Y) para mirar en la dirección (dx, dz). */
const yawOf = (dx: number, dz: number) => Math.atan2(dx, dz);

function useRail() {
  return useMemo(() => {
    const posts: [number, number, number][] = [];
    const n = 13;
    for (let i = 0; i < n; i++) posts.push(around(OUT_ANGLE - RAIL_SPAN + (2 * RAIL_SPAN * i) / (n - 1), RAIL_R));
    const segments = posts.slice(1).map((b, i) => {
      const a = posts[i]!;
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
      return { mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] as [number, number, number], len, yaw: yawOf(b[0] - a[0], b[2] - a[2]) };
    });
    return { posts, segments };
  }, []);
}

/** Bandera que ondea (vértices animados). */
function Flag({ position }: { position: [number, number, number] }) {
  const mesh = useRef<Mesh>(null);
  const geo = useMemo(() => new PlaneGeometry(1.6, 1, 12, 4).translate(0.8, 0, 0), []);
  const base = useMemo(() => Float32Array.from(geo.getAttribute("position").array as Float32Array), [geo]);
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const pos = geo.getAttribute("position") as BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3]!;
      pos.setZ(i, Math.sin(x * 3.2 - t * 6) * 0.14 * (x / 1.6));
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  });
  return (
    <group position={position}>
      <mesh position={[0, 3, 0]} material={metal} castShadow>
        <cylinderGeometry args={[0.05, 0.07, 6, 8]} />
      </mesh>
      <mesh ref={mesh} geometry={geo} material={flagMat} position={[0.05, 5.4, 0]} rotation-y={-OUT_ANGLE} castShadow />
    </group>
  );
}

/** Mirador en la cima: barandal de madera, bandera, binoculares de monedas y banca. Con colisiones. */
export function LookoutPhysics() {
  const { posts, segments } = useRail();
  const flagPos = around(OUT_ANGLE + 0.9, 6.2);
  const scopePos = around(OUT_ANGLE, RAIL_R - 1.2);
  const benchPos = around(OUT_ANGLE - 0.75, RAIL_R - 1.6);
  return (
    <RigidBody type="fixed" colliders={false}>
      {segments.map((s, i) => (
        <group key={i} position={s.mid} rotation-y={s.yaw}>
          <CuboidCollider args={[0.08, 0.6, s.len / 2]} position={[0, 0.6, 0]} />
          {[0.5, 0.95].map((y) => (
            <mesh key={y} position={[0, y, 0]} material={wood} castShadow>
              <boxGeometry args={[0.1, 0.1, s.len + 0.1]} />
            </mesh>
          ))}
        </group>
      ))}
      {posts.map((p, i) => (
        <mesh key={i} position={[p[0], p[1] + 0.55, p[2]]} material={woodDark} castShadow>
          <boxGeometry args={[0.16, 1.1, 0.16]} />
        </mesh>
      ))}

      <Flag position={flagPos} />
      <CuboidCollider args={[0.1, 3, 0.1]} position={[flagPos[0], flagPos[1] + 3, flagPos[2]]} />

      {/* Binoculares turísticos de monedas */}
      <group position={scopePos} rotation-y={yawOf(OUT[0], OUT[1])}>
        <mesh position={[0, 0.55, 0]} material={metal} castShadow>
          <cylinderGeometry args={[0.07, 0.12, 1.1, 8]} />
        </mesh>
        <mesh position={[0, 1.2, 0]} material={metal} castShadow>
          <boxGeometry args={[0.5, 0.3, 0.42]} />
        </mesh>
        {[-0.12, 0.12].map((x) => (
          <mesh key={x} position={[x, 1.24, 0.28]} rotation-x={Math.PI / 2} material={woodDark}>
            <cylinderGeometry args={[0.08, 0.09, 0.2, 10]} />
          </mesh>
        ))}
      </group>
      <CuboidCollider args={[0.3, 0.7, 0.3]} position={[scopePos[0], scopePos[1] + 0.7, scopePos[2]]} />

      {/* Banca mirando al mar */}
      <group position={benchPos} rotation-y={yawOf(OUT[0], OUT[1])}>
        <mesh position={[0, 0.45, 0]} material={wood} castShadow>
          <boxGeometry args={[1.8, 0.08, 0.5]} />
        </mesh>
        <mesh position={[0, 0.8, -0.24]} rotation-x={-0.15} material={wood} castShadow>
          <boxGeometry args={[1.8, 0.4, 0.06]} />
        </mesh>
        {[-0.75, 0.75].map((x) => (
          <mesh key={x} position={[x, 0.22, 0]} material={woodDark}>
            <boxGeometry args={[0.08, 0.44, 0.45]} />
          </mesh>
        ))}
      </group>
      <CuboidCollider args={[0.9, 0.5, 0.3]} position={[benchPos[0], benchPos[1] + 0.5, benchPos[2]]} rotation={[0, yawOf(OUT[0], OUT[1]), 0]} />
    </RigidBody>
  );
}

function Sign({ position, yaw, title, subtitle }: { position: [number, number, number]; yaw: number; title: string; subtitle: string }) {
  return (
    <group position={position} rotation-y={yaw}>
      {[-0.9, 0.9].map((x) => (
        <mesh key={x} position={[x, 1, 0]} material={woodDark} castShadow>
          <boxGeometry args={[0.14, 2, 0.14]} />
        </mesh>
      ))}
      <mesh position={[0, 1.95, 0]} material={wood} castShadow>
        <boxGeometry args={[2.4, 0.95, 0.12]} />
      </mesh>
      <Text font={FONT} position={[0, 2.12, 0.07]} fontSize={0.38} color="#fff6ea" anchorX="center" anchorY="middle" outlineWidth={0.02} outlineColor="#3b2414">
        {title}
      </Text>
      <Text font={FONT} position={[0, 1.72, 0.07]} fontSize={0.2} color="#ffd9a8" anchorX="center" anchorY="middle">
        {subtitle}
      </Text>
    </group>
  );
}

/** Letreros del camino (fuera de la física: <Text> usa Suspense). */
export function LookoutSigns() {
  const [ax, az] = TRAIL.points[0]!;
  const [bx, bz] = TRAIL.points[1]!;
  const dir = Math.hypot(bx - ax, bz - az);
  const ux = (bx - ax) / dir;
  const uz = (bz - az) / dir;
  // Inicio: a un lado del camino, de cara a la carretera.
  const sx = ax + ux * 3 - uz * (TRAIL.width / 2 + 1.6);
  const sz = az + uz * 3 + ux * (TRAIL.width / 2 + 1.6);
  // Entrada a la explanada.
  const last = TRAIL.points[TRAIL.points.length - 2]!;
  const ex = CX + (last[0] - CX) * 0.32;
  const ez = CZ + (last[1] - CZ) * 0.32;
  return (
    <Suspense fallback={null}>
      <Sign position={[sx, heightAt(sx, sz), sz]} yaw={yawOf(-ux, -uz)} title="▲ MIRADOR" subtitle="Camino 4x4 · 28 m de altura" />
      <Sign position={[ex + 3, heightAt(ex + 3, ez), ez]} yaw={yawOf(last[0] - CX, last[1] - CZ)} title="MIRADOR" subtitle={`${Math.round(LOOKOUT_HEIGHT)} m · Vista de toda la isla`} />
    </Suspense>
  );
}
