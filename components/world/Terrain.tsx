"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, HeightfieldCollider, RigidBody } from "@react-three/rapier";
import {
  BufferAttribute,
  Color,
  DoubleSide,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { ISLAND_RADIUS, LOOKOUT, PLAZA_RADIUS, RADIAL_ROADS, RING_RADIUS, ROAD_WIDTH, TRAIL, seededRandom, trailDistance, CREEK, creekDistance, mudAt, SIERRA, SIERRA_TRAIL, SIERRA_PLAZA, SUMMIT, onSierraRoad, polyNearest, riverNearest, DESERT, OASIS, onDesertRoad } from "@/lib/world";
import { envState } from "@/lib/environment";
import { BEACH_START, TERRAIN_SEGMENTS, TERRAIN_SIZE, desertWeight, effectiveRadius, heightAt, heightfieldData } from "@/lib/terrain";

/** Suelo low-poly con colores por triángulo: césped, roca en pendientes, nieve en cimas y arena. */
function Ground() {
  const geometry = useMemo(() => {
    const g = new PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_SEGMENTS, TERRAIN_SEGMENTS).rotateX(-Math.PI / 2).toNonIndexed();
    const pos = g.getAttribute("position");
    const colors = new Float32Array(pos.count * 3);
    const rand = seededRandom(7);
    const grassA = new Color("#7cc95a");
    const grassB = new Color("#94d76a");
    const grassC = new Color("#6bb84f");
    const sand = new Color("#f3d9a4");
    const wetSand = new Color("#d9b77c");
    const dryGrass = new Color("#a9c75e");
    const rock = new Color("#8f8478");
    const rockDark = new Color("#776c63");
    const snow = new Color("#f4f2ee");
    const dirt = new Color("#b98d5c");
    const dirtDark = new Color("#a47a4c");
    const pebble = new Color("#9c8f7a");
    const pebbleDark = new Color("#7d7262");
    const mud = new Color("#8a6a45");
    const wetMud = new Color("#5b4128");
    const duneA = new Color("#efcd8c");
    const duneB = new Color("#e8c27c");
    const duneShade = new Color("#d6a865");
    const redRock = new Color("#c0673f");
    const redRockDark = new Color("#a4512f");
    const mesaTop = new Color("#c98d5b");
    const oasisGrass = new Color("#5fb94a");
    const c = new Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, heightAt(x, z));
    }
    for (let t = 0; t < pos.count; t += 3) {
      const cx = (pos.getX(t) + pos.getX(t + 1) + pos.getX(t + 2)) / 3;
      const cz = (pos.getZ(t) + pos.getZ(t + 1) + pos.getZ(t + 2)) / 3;
      const r = Math.hypot(cx, cz);
      const n = rand();
      const y0 = pos.getY(t);
      const y1 = pos.getY(t + 1);
      const y2 = pos.getY(t + 2);
      const h = (y0 + y1 + y2) / 3;
      // Pendiente aproximada del triángulo (diferencia de alturas / tamaño de celda).
      const slope = (Math.max(y0, y1, y2) - Math.min(y0, y1, y2)) / (TERRAIN_SIZE / TERRAIN_SEGMENTS);
      const er = r < 100 ? r : effectiveRadius(cx, cz);
      const inSierra = r > 100 && Math.hypot(cx - SIERRA.center[0], cz - SIERRA.center[1]) < SIERRA.radius + 26;
      const river = inSierra ? riverNearest(cx, cz) : null;
      const onTrail =
        trailDistance(cx, cz).d < TRAIL.width / 2 + 0.6 ||
        Math.hypot(cx - LOOKOUT.position[0], cz - LOOKOUT.position[1]) < LOOKOUT.radius ||
        (inSierra &&
          (polyNearest(SIERRA_TRAIL.points, cx, cz).d < SIERRA_TRAIL.width / 2 + 0.6 ||
            Math.hypot(cx - SUMMIT.position[0], cz - SUMMIT.position[1]) < SUMMIT.radius ||
            onSierraRoad(cx, cz, 1.2) ||
            Math.hypot(cx - SIERRA_PLAZA.position[0], cz - SIERRA_PLAZA.position[1]) < SIERRA_PLAZA.radius + 1));
      const nearDesert = r > RING_RADIUS && Math.hypot(cx - DESERT.center[0], cz - DESERT.center[1]) < DESERT.radius + 70;
      const wd = nearDesert ? desertWeight(cx, cz) : 0;
      const desertRoad = nearDesert && onDesertRoad(cx, cz, 0.8);
      const creek = r < 100 ? creekDistance(cx, cz).d : 99;
      const mudK = r < 100 ? mudAt(cx, cz) : 0;
      const dOasis = wd > 0 ? Math.hypot(cx - OASIS.position[0], cz - OASIS.position[1]) : 99;
      if (dOasis < OASIS.radius + 1.5) c.copy(n < 0.5 ? pebble : wetMud);
      else if (desertRoad && dOasis > OASIS.plaza - 1) c.copy(n < 0.5 ? dirt : dirtDark);
      else if (dOasis < OASIS.plaza + 2) c.copy(n < 0.5 ? oasisGrass : grassC);
      else if (wd > 0.45 + (n - 0.5) * 0.3 && er < BEACH_START - 3) {
        // Desierto: roca roja a franjas en las paredes de las mesetas, arena en las dunas.
        if (h > DESERT.floor + 6 && slope < 0.35) c.copy(mesaTop).multiplyScalar(0.94 + n * 0.1);
        else if (h > DESERT.floor + 3.5 && slope > 0.55) c.copy(Math.floor(h / 1.3) % 2 ? redRock : redRockDark);
        else if (slope > 0.5) c.copy(duneShade);
        else c.copy(n < 0.5 ? duneA : duneB);
      } else if (river && river.d < river.bed + 1) c.copy(n < 0.5 ? pebble : pebbleDark);
      else if (river && river.d < river.bed + 2.5 && h < river.water + 1.5) c.copy(n < 0.6 ? mud : dirtDark);
      else if (mudK > 0.35) c.copy(n < 0.5 ? wetMud : mud).multiplyScalar(0.8);
      else if (mudK > 0.05) c.copy(n < 0.6 ? mud : dirtDark);
      else if (creek < CREEK.bed + 1) c.copy(n < 0.5 ? pebble : pebbleDark);
      else if (creek < CREEK.bed + 3.5) c.copy(n < 0.6 ? mud : dirtDark);
      else if (onTrail || desertRoad) c.copy(n < 0.5 ? dirt : dirtDark);
      else if (er < BEACH_START - 3 && h > 15.5 + n * 2) c.copy(snow);
      else if (er < BEACH_START - 3 && (slope > 0.75 || h > 11)) c.copy(n < 0.5 ? rock : rockDark);
      else if (er < BEACH_START - 3 && h > 4) c.copy(n < 0.5 ? dryGrass : grassB);
      else if (er < BEACH_START - 3) c.copy(n < 0.33 ? grassA : n < 0.66 ? grassB : grassC);
      else if (er < BEACH_START + 14) c.copy(sand).lerp(wetSand, n * 0.25);
      else c.copy(wetSand).multiplyScalar(0.85 + n * 0.1);
      for (let k = 0; k < 3; k++) colors.set([c.r, c.g, c.b], (t + k) * 3);
    }
    g.setAttribute("color", new BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }, []);

  return (
    <mesh geometry={geometry} receiveShadow>
      <meshStandardMaterial vertexColors flatShading roughness={0.95} />
    </mesh>
  );
}

/** Mar low-poly con olas animadas en el shader (flatShading recalcula normales por cara). */
function Water() {
  const uniforms = useRef({ uTime: { value: 0 } });
  const material = useMemo(() => {
    const m = new MeshStandardMaterial({ color: "#2fb7d6", roughness: 0.12, metalness: 0.15, flatShading: true, transparent: true, opacity: 0.92 });
    m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
      shader.uniforms.uTime = uniforms.current.uTime;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uTime;")
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
           vec4 wp = modelMatrix * vec4(position, 1.0);
           transformed.z += sin(wp.x * 0.09 + uTime * 1.1) * 0.35 + cos(wp.z * 0.11 + uTime * 0.8) * 0.3;`,
        );
    };
    return m;
  }, []);

  useFrame((_, dt) => {
    uniforms.current.uTime.value += dt;
  });

  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, -1.3, 0]} material={material}>
      <planeGeometry args={[1600, 1600, 120, 120]} />
    </mesh>
  );
}

/** Islas lejanas decorativas en el horizonte. */
function DistantIslands() {
  const items = useMemo(() => {
    const rand = seededRandom(99);
    return Array.from({ length: 14 }, (_, i) => {
      const a = (i / 14) * Math.PI * 2 + rand() * 0.3;
      const r = 300 + rand() * 120;
      return { x: Math.cos(a) * r, z: Math.sin(a) * r, s: 18 + rand() * 30, h: 0.6 + rand() * 1.2, hue: rand() };
    }).filter((it) => Math.hypot(it.x - DESERT.center[0], it.z - DESERT.center[1]) > DESERT.radius + 70);
  }, []);
  return (
    <group>
      {items.map((it, i) => (
        <mesh key={i} position={[it.x, -2, it.z]} scale={[it.s, it.s * it.h, it.s]}>
          <coneGeometry args={[1, 1, 6]} />
          <meshStandardMaterial color={it.hue > 0.5 ? "#7fb86a" : "#9cc47a"} flatShading roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

/** Plaza central, carretera circular y carreteras radiales con líneas discontinuas instanciadas. */
function Roads() {
  const dashes = useRef<InstancedMesh>(null);
  const dashData = useMemo(() => {
    const list: { x: number; z: number; yaw: number }[] = [];
    // Anillo
    const n = Math.floor((2 * Math.PI * RING_RADIUS) / 7);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      list.push({ x: Math.cos(a) * RING_RADIUS, z: Math.sin(a) * RING_RADIUS, yaw: -a });
    }
    // Radiales
    for (const road of RADIAL_ROADS) {
      const [ax, az] = road.from;
      const [bx, bz] = road.to;
      const len = Math.hypot(bx - ax, bz - az);
      const yaw = Math.atan2(bx - ax, bz - az);
      for (let d = 4; d < len - 6; d += 7) {
        list.push({ x: ax + ((bx - ax) * d) / len, z: az + ((bz - az) * d) / len, yaw });
      }
    }
    return list;
  }, []);

  useEffect(() => {
    const mesh = dashes.current;
    if (!mesh) return;
    const o = new Object3D();
    dashData.forEach((d, i) => {
      o.position.set(d.x, 0.06, d.z);
      o.rotation.set(0, d.yaw, 0);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [dashData]);

  // Asfalto compartido: con lluvia baja la rugosidad y se oscurece (efecto mojado con reflejos).
  useFrame(() => {
    const r = envState.rain;
    for (const m of [asphaltMat, asphaltRingMat]) {
      m.roughness = 0.9 - r * 0.72;
      m.metalness = r * 0.25;
      m.color.set("#4b4656").multiplyScalar(1 - r * 0.35);
    }
  });

  return (
    <group>
      {/* Plaza */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.03, 0]} receiveShadow>
        <circleGeometry args={[PLAZA_RADIUS, 48]} />
        <meshStandardMaterial color="#efe1cc" roughness={0.85} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.035, 0]} receiveShadow>
        <ringGeometry args={[PLAZA_RADIUS - 0.8, PLAZA_RADIUS, 48]} />
        <meshStandardMaterial color="#ff8a6b" roughness={0.8} />
      </mesh>
      {/* Anillo */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.04, 0]} receiveShadow>
        <ringGeometry args={[RING_RADIUS - ROAD_WIDTH / 2, RING_RADIUS + ROAD_WIDTH / 2, 160, 1]} />
        <primitive object={asphaltRingMat} attach="material" />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} rotation-x={-Math.PI / 2} position={[0, 0.05, 0]}>
          <ringGeometry args={[RING_RADIUS + (s * ROAD_WIDTH) / 2 - 0.25, RING_RADIUS + (s * ROAD_WIDTH) / 2 + 0.25, 160, 1]} />
          <meshStandardMaterial color="#fff6ea" roughness={0.6} />
        </mesh>
      ))}
      {/* Radiales */}
      {RADIAL_ROADS.map((road, i) => {
        const [ax, az] = road.from;
        const [bx, bz] = road.to;
        const len = Math.hypot(bx - ax, bz - az);
        const yaw = Math.atan2(bx - ax, bz - az);
        return (
          <group key={i} position={[(ax + bx) / 2, 0, (az + bz) / 2]} rotation-y={yaw}>
            <mesh rotation-x={-Math.PI / 2} position={[0, 0.045, 0]} receiveShadow>
              <planeGeometry args={[ROAD_WIDTH, len]} />
              <primitive object={asphaltMat} attach="material" />
            </mesh>
            {[-1, 1].map((s) => (
              <mesh key={s} rotation-x={-Math.PI / 2} position={[(s * ROAD_WIDTH) / 2, 0.055, 0]}>
                <planeGeometry args={[0.5, len]} />
                <meshStandardMaterial color="#fff6ea" roughness={0.6} />
              </mesh>
            ))}
          </group>
        );
      })}
      <instancedMesh ref={dashes} args={[undefined, undefined, dashData.length]} receiveShadow>
        <boxGeometry args={[0.35, 0.02, 3]} />
        <meshStandardMaterial color="#ffc23d" roughness={0.6} />
      </instancedMesh>
    </group>
  );
}

const asphaltMat = new MeshStandardMaterial({ color: "#4b4656", roughness: 0.9 });
const asphaltRingMat = new MeshStandardMaterial({ color: "#4b4656", roughness: 0.9, side: DoubleSide });

/** Suelo físico y muro invisible alrededor de la isla. */
function TerrainColliders() {
  const hf = useMemo(() => heightfieldData(), []);
  const walls = useMemo(() => {
    // Círculo de la isla y círculo de la sierra; cada tramo se omite si cae en tierra del otro.
    const ring = (cx: number, cz: number, r: number, n: number) => {
      const half = (Math.PI * r) / n + 0.5;
      return Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2;
        return { pos: [cx + Math.cos(a) * r, 3, cz + Math.sin(a) * r] as [number, number, number], yaw: -a, half };
      });
    };
    const coast = BEACH_START + 7;
    return [...ring(0, 0, ISLAND_RADIUS + 3, 60), ...ring(SIERRA.center[0], SIERRA.center[1], SIERRA.radius + 5, 40), ...ring(DESERT.center[0], DESERT.center[1], DESERT.radius + 5, 44)].filter((w) => effectiveRadius(w.pos[0], w.pos[2]) > coast - 3);
  }, []);

  return (
    <RigidBody type="fixed" colliders={false} name="ground">
      {/* Terreno con relieve: misma función de altura que la malla visual. */}
      <HeightfieldCollider args={[hf.n, hf.n, hf.heights as unknown as number[], { x: TERRAIN_SIZE, y: 1, z: TERRAIN_SIZE }]} friction={1} />
      {walls.map((w, i) => (
        <CuboidCollider key={i} args={[1, 6, w.half]} position={w.pos} rotation={[0, w.yaw, 0]} />
      ))}
    </RigidBody>
  );
}

export function TerrainVisuals() {
  return (
    <>
      <Ground />
      <Water />
      <DistantIslands />
      <Roads />
    </>
  );
}

export { TerrainColliders };
