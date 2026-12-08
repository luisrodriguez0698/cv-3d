"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedMesh, MeshStandardMaterial, Object3D, ShaderMaterial } from "three";
import { carState } from "@/lib/carState";
import { envState } from "@/lib/environment";
import { woodSignTexture } from "@/lib/canvasTexture";
import { heightAt } from "@/lib/terrain";
import { BRIDGES, RIVER, SIERRA_PLAZA, SIERRA_ROAD, SIERRA_ANGLE, SUMMIT, polyNearest, sierraPoint, type Bridge, type PolyPoint } from "@/lib/world";
import { useProgress } from "@/store/useProgress";
import { frag, vert } from "./Creek";

/**
 * La sierra del suroeste: carretera asfaltada con puerto, cañón con puente de concreto,
 * río con puente de madera, camino de tierra a la cumbre (con bandera y logro) y letreros.
 * El relieve, el río y los caminos se tallan en lib/terrain (misma altura para física y vista).
 */

const asphalt = new MeshStandardMaterial({ color: "#4b4656", roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 });
const lineMat = new MeshStandardMaterial({ color: "#ffc23d", roughness: 0.6 });
const concrete = new MeshStandardMaterial({ color: "#b9b4ad", roughness: 0.85 });
const concreteDark = new MeshStandardMaterial({ color: "#8f8a84", roughness: 0.9 });
const wood = new MeshStandardMaterial({ color: "#8a5a33", roughness: 0.85 });
const woodDark = new MeshStandardMaterial({ color: "#5e3b1f", roughness: 0.9 });
const steel = new MeshStandardMaterial({ color: "#6c7078", roughness: 0.5, metalness: 0.6 });

/** Puntos cada `step` m a lo largo de una polilínea: [x, z, avance]. */
function densify(points: PolyPoint[], step: number) {
  const out: [number, number, number][] = [];
  let acc = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const len = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!);
    const n = Math.max(1, Math.ceil(len / step));
    for (let j = i === 1 ? 0 : 1; j <= n; j++) out.push([a[0]! + ((b[0]! - a[0]!) * j) / n, a[1]! + ((b[1]! - a[1]!) * j) / n, acc + (len * j) / n]);
    acc += len;
  }
  return out;
}

/** ¿El punto (x, z) está sobre el tramo de algún puente? */
function onBridge(x: number, z: number, b: Bridge, margin = 0) {
  const dx = b.to[0] - b.from[0];
  const dz = b.to[1] - b.from[1];
  const len = Math.hypot(dx, dz);
  const t = ((x - b.from[0]) * dx + (z - b.from[1]) * dz) / (len * len);
  return t > -margin / len && t < 1 + margin / len;
}

/** Cinta de asfalto que sigue el terreno tallado (sin los tramos de puente). */
function useRoadGeometry() {
  return useMemo(() => {
    const path = densify(SIERRA_ROAD.points, 2);
    const half = SIERRA_ROAD.width / 2;
    const pos: number[] = [];
    const idx: number[] = [];
    let prevOk = false;
    path.forEach(([x, z], i) => {
      const prev = path[Math.max(0, i - 1)]!;
      const next = path[Math.min(path.length - 1, i + 1)]!;
      const l = Math.hypot(next[0] - prev[0], next[1] - prev[1]) || 1;
      const tx = (next[0] - prev[0]) / l;
      const tz = (next[1] - prev[1]) / l;
      const ok = !BRIDGES.some((b) => b.kind === "concrete" && onBridge(x, z, b, -0.5));
      const y = heightAt(x, z) + 0.05;
      for (const sd of [-1, 1]) pos.push(x - tz * half * sd, y, z + tx * half * sd);
      if (i > 0 && ok && prevOk) {
        const a = (i - 1) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      prevOk = ok;
    });
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return { geometry: g, path };
  }, []);
}

function RoadDashes({ path }: { path: [number, number, number][] }) {
  const ref = useRef<InstancedMesh>(null);
  const items = useMemo(() => path.filter((p, i) => i % 3 === 1 && p[2] > 6 && !BRIDGES.some((b) => onBridge(p[0], p[1], b, 1))), [path]);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new Object3D();
    items.forEach(([x, z], i) => {
      const n = polyNearest(SIERRA_ROAD.points, x, z);
      o.position.set(x, heightAt(x, z) + 0.08, z);
      o.rotation.set(0, Math.atan2(n.dir[0], n.dir[1]), 0);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  }, [items]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, items.length]} material={lineMat} receiveShadow>
      <boxGeometry args={[0.3, 0.02, 2.4]} />
    </instancedMesh>
  );
}

/** Puente: tablero, barandales y pilares. Colisiones del tablero y de los barandales. */
function BridgeMesh({ b }: { b: Bridge }) {
  const dx = b.to[0] - b.from[0];
  const dz = b.to[1] - b.from[1];
  const len = Math.hypot(dx, dz);
  const yaw = Math.atan2(dx, dz);
  const mid: [number, number] = [(b.from[0] + b.to[0]) / 2, (b.from[1] + b.to[1]) / 2];
  const concreteKind = b.kind === "concrete";
  const thick = concreteKind ? 0.9 : 0.35;
  const half = b.width / 2;
  // Pilares hasta el fondo del cañón.
  const pillars = useMemo(() => {
    const out: { t: number; bottom: number }[] = [];
    const n = concreteKind ? 4 : 3;
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const x = b.from[0] + dx * t;
      const z = b.from[1] + dz * t;
      out.push({ t: (t - 0.5) * len, bottom: Math.min(...[-half + 1, 0, half - 1].map((s) => heightAt(x + Math.cos(yaw) * s, z - Math.sin(yaw) * s))) - 0.5 });
    }
    return out;
  }, [b, dx, dz, len, half, yaw, concreteKind]);
  const planks = useMemo(() => (concreteKind ? [] : Array.from({ length: Math.floor(len / 0.6) }, (_, i) => -len / 2 + 0.3 + i * 0.6)), [concreteKind, len]);

  return (
    <group position={[mid[0], 0, mid[1]]} rotation-y={yaw}>
      {/* Tablero */}
      <mesh position={[0, b.deck - thick / 2, 0]} material={concreteKind ? concrete : woodDark} castShadow receiveShadow>
        <boxGeometry args={[b.width, thick, len]} />
      </mesh>
      {concreteKind ? (
        <>
          <mesh position={[0, b.deck + 0.012, 0]} material={asphalt} receiveShadow>
            <boxGeometry args={[b.width - 1.2, 0.02, len]} />
          </mesh>
          {/* Parapetos de concreto */}
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * (half - 0.25), b.deck + 0.45, 0]} material={concreteDark} castShadow>
              <boxGeometry args={[0.5, 0.9, len]} />
            </mesh>
          ))}
          {/* Faroles del puente */}
          {[-0.3, 0.3].flatMap((f) =>
            [-1, 1].map((s) => (
              <group key={`${f}${s}`} position={[s * (half - 0.25), b.deck + 0.9, f * len]}>
                <mesh position={[0, 1.3, 0]} material={steel}>
                  <cylinderGeometry args={[0.07, 0.09, 2.6, 6]} />
                </mesh>
                <mesh position={[0, 2.65, 0]}>
                  <sphereGeometry args={[0.22, 10, 8]} />
                  <meshStandardMaterial color="#fff3cf" emissive="#ffd88a" emissiveIntensity={1.4} toneMapped={false} />
                </mesh>
              </group>
            )),
          )}
        </>
      ) : (
        <>
          {/* Tablones y barandal de madera */}
          {planks.map((z) => (
            <mesh key={z} position={[0, b.deck + 0.02, z]} material={wood} receiveShadow>
              <boxGeometry args={[b.width - 0.1, 0.05, 0.52]} />
            </mesh>
          ))}
          {[-1, 1].map((s) => (
            <group key={s}>
              {Array.from({ length: Math.floor(len / 2.5) + 1 }, (_, i) => -len / 2 + i * (len / Math.floor(len / 2.5))).map((z) => (
                <mesh key={z} position={[s * (half - 0.15), b.deck + 0.55, z]} material={woodDark} castShadow>
                  <boxGeometry args={[0.18, 1.1, 0.18]} />
                </mesh>
              ))}
              <mesh position={[s * (half - 0.15), b.deck + 1.05, 0]} material={wood}>
                <boxGeometry args={[0.12, 0.12, len]} />
              </mesh>
              <mesh position={[s * (half - 0.15), b.deck + 0.6, 0]} material={wood}>
                <boxGeometry args={[0.08, 0.08, len]} />
              </mesh>
            </group>
          ))}
        </>
      )}
      {/* Pilares */}
      {pillars.map((p) => {
        const top = b.deck - thick;
        const h = Math.max(0.5, top - p.bottom);
        return concreteKind ? (
          <mesh key={p.t} position={[0, p.bottom + h / 2, p.t]} material={concreteDark} castShadow>
            <boxGeometry args={[b.width - 2.5, h, 1.6]} />
          </mesh>
        ) : (
          <group key={p.t}>
            {[-1, 1].map((s) => (
              <mesh key={s} position={[s * (half - 0.5), p.bottom + h / 2, p.t]} material={woodDark} castShadow>
                <cylinderGeometry args={[0.18, 0.22, h, 7]} />
              </mesh>
            ))}
          </group>
        );
      })}
      <RigidBody type="fixed" colliders={false} name="bridge">
        <CuboidCollider args={[half, thick / 2, len / 2 + 0.4]} position={[0, b.deck - thick / 2, 0]} friction={1} />
        {[-1, 1].map((s) => (
          <CuboidCollider key={s} args={[0.2, 0.6, len / 2]} position={[s * (half - 0.2), b.deck + 0.6, 0]} />
        ))}
      </RigidBody>
    </group>
  );
}

/** Agua del río (mismo sombreado animado que el arroyo). */
function RiverWater() {
  const geometry = useMemo(() => {
    const path = densify(RIVER.points, 1.8);
    const pos: number[] = [];
    const flow: number[] = [];
    const side: number[] = [];
    const idx: number[] = [];
    path.forEach(([x, z, s], i) => {
      const prev = path[Math.max(0, i - 1)]!;
      const next = path[Math.min(path.length - 1, i + 1)]!;
      const l = Math.hypot(next[0] - prev[0], next[1] - prev[1]) || 1;
      const tx = (next[0] - prev[0]) / l;
      const tz = (next[1] - prev[1]) / l;
      const n = polyNearest(RIVER.points, x, z);
      const half = n.v[1]! + 1.6;
      const y = n.v[0]! + 0.02;
      for (const sd of [-1, 1]) {
        pos.push(x - tz * half * sd, y, z + tx * half * sd);
        flow.push(s);
        side.push(sd);
      }
      if (i > 0) {
        const a = (i - 1) * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    });
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("aFlow", new BufferAttribute(new Float32Array(flow), 1));
    g.setAttribute("aSide", new BufferAttribute(new Float32Array(side), 1));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
  }, []);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: vert,
        fragmentShader: frag,
        uniforms: {
          uTime: { value: 0 },
          uDeep: { value: new Color("#1f86a8") },
          uShallow: { value: new Color("#6cc8d6") },
          uFoam: { value: new Color("#f2fbff") },
          uNight: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
      }),
    [],
  );
  useFrame((_, dt) => {
    material.uniforms.uTime!.value += Math.min(dt, 0.1) * 1.3;
    material.uniforms.uNight!.value = envState.night;
  });
  return <mesh geometry={geometry} material={material} renderOrder={1} />;
}

/** Letrero de madera sobre dos postes, mirando hacia `yaw`. */
export function Sign({ position, yaw, title, sub }: { position: [number, number]; yaw: number; title: string; sub?: string }) {
  const tex = useMemo(() => woodSignTexture(title, sub), [title, sub]);
  const y = heightAt(position[0], position[1]);
  return (
    <group position={[position[0], y, position[1]]} rotation-y={yaw}>
      {[-0.9, 0.9].map((x) => (
        <mesh key={x} position={[x, 1.1, 0]} material={woodDark} castShadow>
          <boxGeometry args={[0.14, 2.2, 0.14]} />
        </mesh>
      ))}
      <mesh position={[0, 2.05, 0.08]}>
        <planeGeometry args={[2.6, 1.3]} />
        <meshStandardMaterial map={tex} roughness={0.85} />
      </mesh>
      <mesh position={[0, 2.05, 0.02]} material={woodDark}>
        <boxGeometry args={[2.7, 1.4, 0.08]} />
      </mesh>
    </group>
  );
}

/** Bandera en la cumbre que ondea; al llegar en la camioneta, logro. */
function Summit() {
  const flag = useRef<Group>(null);
  const [x, z] = SUMMIT.position;
  const y = SUMMIT.height;
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (flag.current) flag.current.rotation.y = Math.sin(t * 2.2) * 0.25 + 0.3;
    if (Math.hypot(carState.position.x - x, carState.position.z - z) < SUMMIT.radius && carState.position.y > y - 1 && !carState.destroyed) useProgress.getState().unlock("summit");
  });
  return (
    <group position={[x, y, z]}>
      <mesh position={[0, 3, 0]} material={steel} castShadow>
        <cylinderGeometry args={[0.07, 0.09, 6, 8]} />
      </mesh>
      <group ref={flag} position={[0, 5.4, 0]}>
        <mesh position={[0.9, 0, 0]} castShadow>
          <boxGeometry args={[1.8, 1.1, 0.03]} />
          <meshStandardMaterial color="#ff6b5b" roughness={0.8} side={DoubleSide} />
        </mesh>
      </group>
      {/* Mojonera de piedras */}
      {[0, 1, 2, 3, 4].map((i) => (
        <mesh key={i} position={[Math.cos(i * 1.3) * 0.6, 0.25 + (i % 2) * 0.2, Math.sin(i * 1.3) * 0.6]} rotation={[i, i * 2, 0]} castShadow>
          <dodecahedronGeometry args={[0.45, 0]} />
          <meshStandardMaterial color="#9d968a" flatShading roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

const DEG = Math.PI / 180;

export default function Sierra() {
  const road = useRoadGeometry();
  const plazaY = heightAt(SIERRA_PLAZA.position[0], SIERRA_PLAZA.position[1]) + 0.05;
  // Letreros mirando a quien llega (hacia el centro de la isla).
  const inward = Math.atan2(-Math.cos(SIERRA_ANGLE * DEG), -Math.sin(SIERRA_ANGLE * DEG));
  return (
    <group>
      <mesh geometry={road.geometry} material={asphalt} receiveShadow />
      <RoadDashes path={road.path} />
      <mesh position={[SIERRA_PLAZA.position[0], plazaY, SIERRA_PLAZA.position[1]]} rotation-x={-Math.PI / 2} material={asphalt} receiveShadow>
        <circleGeometry args={[SIERRA_PLAZA.radius, 32]} />
      </mesh>
      {BRIDGES.map((b, i) => (
        <BridgeMesh key={i} b={b} />
      ))}
      <RiverWater />
      <Summit />
      <Sign position={sierraPoint(104, -7.5)} yaw={inward} title="Sierra ⛰️" sub="Cañón · Río · Cumbre (4L)" />
      <Sign position={sierraPoint(150, -8)} yaw={inward} title="← Cumbre" sub="Camino de tierra · 4x4" />
      <Sign position={sierraPoint(156, 7.5)} yaw={inward} title="Puente del Cañón" sub="Ceda el paso ✋" />
      <Sign position={sierraPoint(221, 6)} yaw={inward} title="Mirador del Cañón" />
    </group>
  );
}
