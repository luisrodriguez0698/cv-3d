"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { DoubleSide, Group, InstancedMesh, MeshStandardMaterial, Object3D } from "three";
import { carState } from "@/lib/carState";
import { heightAt } from "@/lib/terrain";
import { DESERT, DESERT_ANGLE, EAGLE_MESA, OASIS, desertPoint, inDesert, seededRandom } from "@/lib/world";
import { useProgress } from "@/store/useProgress";
import { useGame } from "@/store/useGame";
import { Sign } from "./Sierra";

/**
 * El desierto del este: laguna del oasis, letreros, la bandera de la Mesa del Águila (logro)
 * y matorrales rodantes empujados por el viento. Dunas, mesetas y pista se tallan en lib/terrain;
 * palmeras y cactus son "árboles" de Nature (se pueden derribar).
 */

const steel = new MeshStandardMaterial({ color: "#6c7078", roughness: 0.5, metalness: 0.6 });
const DEG = Math.PI / 180;

/** Laguna del oasis: agua quieta con un leve brillo. */
function OasisWater() {
  const mat = useMemo(() => new MeshStandardMaterial({ color: "#2aa6c2", roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.85 }), []);
  const ref = useRef<Group>(null);
  useFrame((state) => {
    if (ref.current) ref.current.position.y = OASIS.water + Math.sin(state.clock.elapsedTime * 0.8) * 0.02;
  });
  return (
    <group ref={ref} position={[OASIS.position[0], OASIS.water, OASIS.position[1]]}>
      <mesh rotation-x={-Math.PI / 2} material={mat} renderOrder={1}>
        <circleGeometry args={[OASIS.radius + 1.2, 28]} />
      </mesh>
    </group>
  );
}

/** Bandera en la cima de la Mesa del Águila; llegar arriba en la camioneta da el logro. */
function MesaFlag() {
  const flag = useRef<Group>(null);
  const [x, z] = EAGLE_MESA.position;
  const y = heightAt(x, z);
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (flag.current) flag.current.rotation.y = Math.sin(t * 2.4) * 0.25 + 0.3;
    if (Math.hypot(carState.position.x - x, carState.position.z - z) < EAGLE_MESA.radius && carState.position.y > y - 1 && !carState.destroyed) useProgress.getState().unlock("mesa");
  });
  return (
    <group position={[x, y, z]}>
      <mesh position={[0, 3, 0]} material={steel} castShadow>
        <cylinderGeometry args={[0.07, 0.09, 6, 8]} />
      </mesh>
      <group ref={flag} position={[0, 5.4, 0]}>
        <mesh position={[0.9, 0, 0]} castShadow>
          <boxGeometry args={[1.8, 1.1, 0.03]} />
          <meshStandardMaterial color="#ffb020" roughness={0.8} side={DoubleSide} />
        </mesh>
      </group>
    </group>
  );
}

/** Logro del oasis al llegar a la explanada. */
function OasisTrigger() {
  useFrame(() => {
    if (carState.destroyed) return;
    if (Math.hypot(carState.position.x - OASIS.position[0], carState.position.z - OASIS.position[1]) < OASIS.plaza) useProgress.getState().unlock("oasis");
  });
  return null;
}

/** Matorrales secos que ruedan con el viento por las dunas. */
function Tumbleweeds() {
  const quality = useGame((s) => s.quality);
  const count = quality === "low" ? 4 : 8;
  const ref = useRef<InstancedMesh>(null);
  const items = useMemo(() => {
    const rand = seededRandom(77);
    return Array.from({ length: count }, () => ({ a: rand() * Math.PI * 2, r: Math.sqrt(rand()) * (DESERT.radius - 15), s: 0.45 + rand() * 0.35, speed: 2.5 + rand() * 3, phase: rand() * 10, roll: 0 }));
  }, [count]);
  const o = useMemo(() => new Object3D(), []);
  // Viento: sopla a lo largo del eje de las dunas.
  const wind = useMemo(() => [0.93, 0.37] as const, []);
  useFrame((state, rawDt) => {
    const m = ref.current;
    if (!m) return;
    const dt = Math.min(rawDt, 0.1);
    const t = state.clock.elapsedTime;
    // Solo se animan si el coche anda cerca del desierto.
    const near = inDesert(carState.position.x, carState.position.z, 120);
    items.forEach((it, i) => {
      let x = DESERT.center[0] + Math.cos(it.a) * it.r;
      let z = DESERT.center[1] + Math.sin(it.a) * it.r;
      if (near) {
        const gust = 0.6 + 0.4 * Math.sin(t * 0.7 + it.phase);
        x += wind[0] * it.speed * gust * dt;
        z += wind[1] * it.speed * gust * dt;
        it.roll += it.speed * gust * dt / it.s;
        // Al salirse de la península vuelve a aparecer en el lado de barlovento.
        let dx = x - DESERT.center[0];
        let dz = z - DESERT.center[1];
        if (Math.hypot(dx, dz) > DESERT.radius - 12) {
          dx = -dx * 0.9;
          dz = -dz * 0.9;
          x = DESERT.center[0] + dx;
          z = DESERT.center[1] + dz;
        }
        it.a = Math.atan2(dz, dx);
        it.r = Math.hypot(dx, dz);
      }
      const bounce = Math.abs(Math.sin(t * 3 + it.phase)) * 0.5;
      o.position.set(x, heightAt(x, z) + it.s + bounce, z);
      o.rotation.set(it.roll * wind[1], 0, -it.roll * wind[0]);
      o.scale.setScalar(it.s);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]} castShadow frustumCulled={false}>
      <icosahedronGeometry args={[1, 1]} />
      <meshStandardMaterial color="#a4824f" wireframe />
    </instancedMesh>
  );
}

export default function Desert() {
  // Letreros mirando a quien llega desde la isla.
  const inward = Math.atan2(-Math.cos(DESERT_ANGLE * DEG), -Math.sin(DESERT_ANGLE * DEG));
  return (
    <group>
      <OasisWater />
      <MesaFlag />
      <OasisTrigger />
      <Tumbleweeds />
      <Sign position={desertPoint(104, -7)} yaw={inward} title="Desierto 🏜️" sub="Dunas · Mesetas · Oasis" />
      <Sign position={desertPoint(176, 1)} yaw={inward} title="Oasis →" sub="Sigue la pista" />
      <Sign position={desertPoint(190, 16)} yaw={inward} title="Mesa del Águila" sub="Rampa de tierra · 4L" />
    </group>
  );
}
