"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { InstancedRigidBodies, type InstancedRigidBodyProps } from "@react-three/rapier";
import { BoxGeometry, Color, ConeGeometry, CylinderGeometry, InstancedMesh, MeshStandardMaterial } from "three";
import { BARREL_GROUPS, BRICK_WALLS, CARDBOARD_PILES, CONE_LINES, CRATE_STACKS, EXTRA_CRATES } from "@/lib/world";
import ExplosiveBarrels from "./ExplosiveBarrels";
import { useWorld } from "@/store/useWorld";

/** Gira un punto local (x, z) según el rumbo y lo traslada. */
function place(origin: [number, number], yaw: number, x: number, y: number, z: number): [number, number, number] {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [origin[0] + x * c + z * s, y, origin[1] - x * s + z * c];
}

function useColors(ref: React.RefObject<InstancedMesh | null>, colors: Color[]) {
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    colors.forEach((c, i) => mesh.setColorAt(i, c));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [ref, colors]);
}

const BRICK = { w: 1.0, h: 0.5, d: 0.5 };
const brickGeo = new BoxGeometry(BRICK.w * 0.98, BRICK.h * 0.96, BRICK.d);
const brickMat = new MeshStandardMaterial({ roughness: 0.85, flatShading: true });

/** Muros de ladrillo en aparejo (filas alternas desplazadas). */
function BrickWalls() {
  const ref = useRef<InstancedMesh>(null);
  const { instances, colors } = useMemo(() => {
    const list: InstancedRigidBodyProps[] = [];
    const cols: Color[] = [];
    const palette = ["#e8553f", "#f06a4a", "#d9462f", "#ff8a5b"].map((c) => new Color(c));
    BRICK_WALLS.forEach((w, wi) => {
      for (let r = 0; r < w.rows; r++) {
        const offset = r % 2 ? BRICK.w / 2 : 0;
        const n = r % 2 ? w.cols - 1 : w.cols;
        for (let c = 0; c < n; c++) {
          const x = (c - (w.cols - 1) / 2) * BRICK.w + offset;
          list.push({ key: `w${wi}-${r}-${c}`, position: place(w.position, w.yaw, x, BRICK.h / 2 + r * BRICK.h + 0.01, 0), rotation: [0, w.yaw, 0] });
          cols.push(palette[(r * 7 + c * 3) % palette.length]!);
        }
      }
    });
    return { instances: list, colors: cols };
  }, []);
  useColors(ref, colors);

  return (
    <InstancedRigidBodies instances={instances} colliders="cuboid" mass={2} friction={0.9} linearDamping={0.2} angularDamping={0.3}>
      <instancedMesh ref={ref} args={[brickGeo, brickMat, instances.length]} castShadow receiveShadow frustumCulled={false} />
    </InstancedRigidBodies>
  );
}

const CRATE = 1.1;
const crateGeo = new BoxGeometry(CRATE, CRATE, CRATE);
const crateMat = new MeshStandardMaterial({ roughness: 0.8, flatShading: true });

/** Pirámides de cajas 4-3-2-1. */
function Crates() {
  const ref = useRef<InstancedMesh>(null);
  const { instances, colors } = useMemo(() => {
    const list: InstancedRigidBodyProps[] = [];
    const cols: Color[] = [];
    const palette = ["#c8955a", "#b98248", "#d9a96b", "#4f8cff", "#22c38e"].map((c) => new Color(c));
    [...CRATE_STACKS, ...EXTRA_CRATES].forEach((s, si) => {
      for (let row = 0; row < 4; row++) {
        const n = 4 - row;
        for (let i = 0; i < n; i++) {
          const x = (i - (n - 1) / 2) * (CRATE + 0.02);
          list.push({ key: `c${si}-${row}-${i}`, position: place(s.position, s.yaw, x, CRATE / 2 + row * CRATE + 0.01, 0), rotation: [0, s.yaw, 0] });
          cols.push(palette[(si * 3 + row * 2 + i) % palette.length]!);
        }
      }
    });
    return { instances: list, colors: cols };
  }, []);
  useColors(ref, colors);

  return (
    <InstancedRigidBodies instances={instances} colliders="cuboid" mass={4} friction={0.8} linearDamping={0.2} angularDamping={0.3}>
      <instancedMesh ref={ref} args={[crateGeo, crateMat, instances.length]} castShadow receiveShadow frustumCulled={false} />
    </InstancedRigidBodies>
  );
}

const coneGeo = new ConeGeometry(0.32, 0.9, 8);
const coneMat = new MeshStandardMaterial({ color: "#ff7a1a", roughness: 0.6, flatShading: true });

function Cones() {
  const instances = useMemo(() => {
    const list: InstancedRigidBodyProps[] = [];
    CONE_LINES.forEach((line, li) => {
      for (let i = 0; i < line.count; i++) {
        const t = line.count === 1 ? 0 : i / (line.count - 1);
        const x = line.from[0] + (line.to[0] - line.from[0]) * t;
        const z = line.from[1] + (line.to[1] - line.from[1]) * t;
        list.push({ key: `k${li}-${i}`, position: [x, 0.46, z] });
      }
    });
    return list;
  }, []);

  return (
    <InstancedRigidBodies instances={instances} colliders="hull" mass={1} friction={0.7} linearDamping={0.3} angularDamping={0.4}>
      <instancedMesh args={[coneGeo, coneMat, instances.length]} castShadow frustumCulled={false} />
    </InstancedRigidBodies>
  );
}

const barrelGeo = new CylinderGeometry(0.45, 0.45, 1.1, 12);
const barrelMat = new MeshStandardMaterial({ roughness: 0.45, metalness: 0.3 });

function Barrels() {
  const ref = useRef<InstancedMesh>(null);
  const { instances, colors } = useMemo(() => {
    const list: InstancedRigidBodyProps[] = [];
    const cols: Color[] = [];
    const palette = ["#4f8cff", "#ff5a4e", "#ffb020", "#22c38e"].map((c) => new Color(c));
    const layout: [number, number][] = [[0, 0], [1, 0], [0.5, 0.87], [-0.5, 0.87], [-1, 0]];
    BARREL_GROUPS.forEach((g, gi) => {
      layout.forEach(([lx, lz], i) => {
        list.push({ key: `b${gi}-${i}`, position: [g[0] + lx, 0.56, g[1] + lz] });
        cols.push(palette[(gi + i) % palette.length]!);
      });
    });
    return { instances: list, colors: cols };
  }, []);
  useColors(ref, colors);

  return (
    <InstancedRigidBodies instances={instances} colliders="hull" mass={8} friction={0.6} linearDamping={0.2} angularDamping={0.3}>
      <instancedMesh ref={ref} args={[barrelGeo, barrelMat, instances.length]} castShadow receiveShadow frustumCulled={false} />
    </InstancedRigidBodies>
  );
}

const BOX = 0.85;
const boxGeo = new BoxGeometry(BOX, BOX, BOX);
const boxMat = new MeshStandardMaterial({ roughness: 0.95, flatShading: true });

/** Cajas de cartón ligeras en pirámide 3x3 + 2x2 + 1: para empujar sin consecuencias. */
function CardboardBoxes() {
  const ref = useRef<InstancedMesh>(null);
  const { instances, colors } = useMemo(() => {
    const list: InstancedRigidBodyProps[] = [];
    const cols: Color[] = [];
    const palette = ["#c9a16b", "#b88d57", "#d8b27c", "#a87c4a"].map((c) => new Color(c));
    CARDBOARD_PILES.forEach((p, pi) => {
      let n = 0;
      [3, 2, 1].forEach((size, layer) => {
        for (let x = 0; x < size; x++)
          for (let z = 0; z < size; z++) {
            const off = (size - 1) / 2;
            list.push({
              key: `cb${pi}-${layer}-${x}-${z}`,
              position: [p[0] + (x - off) * (BOX + 0.02), BOX / 2 + layer * BOX + 0.01, p[1] + (z - off) * (BOX + 0.02)],
              rotation: [0, (pi * 0.7 + n) % 0.3, 0],
            });
            cols.push(palette[(pi + n++) % palette.length]!);
          }
      });
    });
    return { instances: list, colors: cols };
  }, []);
  useColors(ref, colors);

  return (
    <InstancedRigidBodies instances={instances} colliders="cuboid" mass={0.6} friction={0.7} restitution={0.15} linearDamping={0.25} angularDamping={0.35}>
      <instancedMesh ref={ref} args={[boxGeo, boxMat, instances.length]} castShadow receiveShadow frustumCulled={false} />
    </InstancedRigidBodies>
  );
}

/** Objetos con física para chocar y derribar (dentro de <Physics>). */
export default function Destructibles() {
  const resetKey = useWorld((s) => s.resetKey);
  return (
    <group key={resetKey}>
      <BrickWalls />
      <Crates />
      <Cones />
      <Barrels />
      <ExplosiveBarrels />
      <CardboardBoxes />
    </group>
  );
}
