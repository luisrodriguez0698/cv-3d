"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CylinderCollider, RigidBody, type CollisionEnterPayload } from "@react-three/rapier";
import {
  AdditiveBlending,
  Color,
  DoubleSide,
  MeshBasicMaterial,
  PlaneGeometry,
  PointLight,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { DESERT, DESERT_ROAD, ISLAND_RADIUS, LAMPS, OASIS, SIERRA, isFreeSpot, seededRandom } from "@/lib/world";
import { carState } from "@/lib/carState";
import { envState } from "@/lib/environment";
import { glowTexture } from "@/lib/canvasTexture";
import { BEACH_START, desertWeight, effectiveRadius, heightAt } from "@/lib/terrain";
import { emitParticles } from "./fx/Particles";
import { useGame, type Quality } from "@/store/useGame";
import { useWorld } from "@/store/useWorld";
import { registerBreaker, shareBreak } from "@/lib/worldSync";

const COUNTS: Record<Quality, { trees: number; rocks: number; bushes: number; cacti: number }> = {
  high: { trees: 260, rocks: 70, bushes: 220, cacti: 70 },
  medium: { trees: 180, rocks: 50, bushes: 140, cacti: 50 },
  low: { trees: 110, rocks: 30, bushes: 70, cacti: 30 },
};

/** Velocidad (m/s) a partir de la cual el coche derriba cada cosa. */
const BREAK_SPEED = { tree: 8, lamp: 4 };

export interface TreeData {
  index: number;
  x: number;
  /** Altura del terreno en la base del árbol. */
  y: number;
  z: number;
  s: number;
  kind: 0 | 1 | 2 | 3; // 0 = pino (cono), 1 = frondoso (icosaedro), 2 = palmera, 3 = cactus
  color: Color;
}

const TREE_COLORS = ["#4fae4a", "#3d9a45", "#68bf4f", "#ff9f43", "#ff7aa2", "#f4c542"];

// Geometrías compartidas (instancias y árboles derribados usan las mismas).
const trunkGeo = new CylinderGeometry(0.22, 0.32, 2.2, 6);
const pineGeo = new ConeGeometry(1.7, 4.4, 7);
const roundGeo = new IcosahedronGeometry(1.9, 0);
const trunkMat = new MeshStandardMaterial({ color: "#8a5a3c", flatShading: true, roughness: 1 });
// Palmera: tronco alto y delgado, copa de hojas en abanico (conos aplanados y caídos).
const palmTrunkGeo = new CylinderGeometry(0.16, 0.26, 6, 6).translate(0, 3, 0);
const palmTrunkMat = new MeshStandardMaterial({ color: "#9b7a52", flatShading: true, roughness: 1 });
const palmCrownGeo = (() => {
  const parts = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    // Cada hoja: cono muy aplanado que sale del centro y cae hacia fuera.
    const leaf = new ConeGeometry(0.45, 3, 4).rotateZ(-Math.PI / 2 - 0.45).scale(1, 0.25, 1).translate(1.35, -0.45, 0).rotateY(a);
    parts.push(leaf.toNonIndexed());
  }
  parts.push(new IcosahedronGeometry(0.42, 0).toNonIndexed());
  return mergeGeometries(parts)!;
})();
// Cactus (saguaro): tronco y dos brazos en forma de U.
const cactusGeo = (() => {
  const body = new CylinderGeometry(0.32, 0.36, 3, 8).translate(0, 1.5, 0);
  const top = new IcosahedronGeometry(0.32, 1).translate(0, 3, 0);
  const armL1 = new CylinderGeometry(0.2, 0.2, 0.75, 6).rotateZ(Math.PI / 2).translate(-0.62, 1.3, 0);
  const armL2 = new CylinderGeometry(0.2, 0.22, 1.1, 6).translate(-0.95, 1.8, 0);
  const armL3 = new IcosahedronGeometry(0.2, 0).translate(-0.95, 2.35, 0);
  const armR1 = new CylinderGeometry(0.18, 0.18, 0.6, 6).rotateZ(Math.PI / 2).translate(0.55, 1.9, 0);
  const armR2 = new CylinderGeometry(0.18, 0.2, 0.8, 6).translate(0.82, 2.25, 0);
  const armR3 = new IcosahedronGeometry(0.18, 0).translate(0.82, 2.65, 0);
  return mergeGeometries([body, top, armL1, armL2, armL3, armR1, armR2, armR3].map((g) => (g.index ? g.toNonIndexed() : g)))!;
})();
const postGeo = new CylinderGeometry(0.09, 0.14, 4.4, 6);
const bulbGeo = new IcosahedronGeometry(0.34, 1);
const postMat = new MeshStandardMaterial({ color: "#2c2838", roughness: 0.6, metalness: 0.4 });
const bulbMat = new MeshStandardMaterial({ color: "#fff3c9", emissive: "#ffd27a", emissiveIntensity: 3, toneMapped: false });
const deadBulbMat = new MeshStandardMaterial({ color: "#6b6570", roughness: 0.5 });
// Resplandor en el suelo (lejos del coche): degradado suave, nada de círculo plano.
const poolGeo = new PlaneGeometry(13, 13).rotateX(-Math.PI / 2);
const poolMat = new MeshBasicMaterial({ color: "#ffb75e", transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
// Halo alrededor de la bombilla (visible a distancia, lo recoge el bloom).
const haloGeo = new PlaneGeometry(2.6, 2.6);
const haloMat = new MeshBasicMaterial({ color: "#ffd59a", transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
// Pantalla de la farola.
const shadeGeo = new ConeGeometry(0.55, 0.45, 10, 1, true);
const shadeMat = new MeshStandardMaterial({ color: "#2c2838", roughness: 0.5, metalness: 0.5, side: DoubleSide });
const LAMP_LIGHT_COLOR = "#ffc47a";

/** Posiciones deterministas de árboles (se comparten entre visuales y colisiones). */
export function useTrees(): TreeData[] {
  const quality = useGame((s) => s.quality);
  return useMemo(() => {
    const rand = seededRandom(2024);
    const out: TreeData[] = [];
    const target = COUNTS[quality].trees;
    let guard = 0;
    while (out.length < target && guard++ < 20000) {
      const a = rand() * Math.PI * 2;
      const r = 24 + Math.sqrt(rand()) * (ISLAND_RADIUS - 30);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (!isFreeSpot(x, z, 1)) continue;
      if (out.some((t) => Math.hypot(t.x - x, t.z - z) < 4.5)) continue;
      const pick = rand();
      const color = new Color(TREE_COLORS[pick < 0.8 ? Math.floor(rand() * 3) : 3 + Math.floor(rand() * 3)]);
      out.push({ index: out.length, x, y: heightAt(x, z), z, s: 0.8 + rand() * 0.7, kind: rand() < 0.55 ? 0 : 1, color });
    }
    // Bosque de la sierra (más pinos).
    const extra = Math.round(target * 0.35);
    const start = out.length;
    guard = 0;
    while (out.length < start + extra && guard++ < 20000) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * (SIERRA.radius - 6);
      const x = SIERRA.center[0] + Math.cos(a) * r;
      const z = SIERRA.center[1] + Math.sin(a) * r;
      if (Math.hypot(x, z) < ISLAND_RADIUS - 10 || effectiveRadius(x, z) > BEACH_START - 6 || !isFreeSpot(x, z, 1)) continue;
      const y = heightAt(x, z);
      if (y > 20) continue; // sin árboles en las cimas nevadas
      if (out.some((t) => Math.hypot(t.x - x, t.z - z) < 4.5)) continue;
      const color = new Color(TREE_COLORS[Math.floor(rand() * 3)]).multiplyScalar(0.85);
      out.push({ index: out.length, x, y, z, s: 0.9 + rand() * 0.8, kind: 0, color });
    }
    // Oasis: palmeras alrededor de la laguna.
    const palms = 16;
    const roadEnd = DESERT_ROAD.points[DESERT_ROAD.points.length - 1]!;
    const entry = Math.atan2(roadEnd[1]! - OASIS.position[1], roadEnd[0]! - OASIS.position[0]);
    for (let i = 0; i < palms; i++) {
      const a = (i / palms) * Math.PI * 2 + rand() * 0.25;
      const r = OASIS.radius + 2.5 + rand() * 4.5;
      const x = OASIS.position[0] + Math.cos(a) * r;
      const z = OASIS.position[1] + Math.sin(a) * r;
      // Deja libre la entrada de la pista.
      if (Math.abs(Math.atan2(Math.sin(a - entry), Math.cos(a - entry))) < 0.5) continue;
      const color = new Color(["#3f9e3a", "#4cae42", "#5bbb48"][i % 3]!);
      out.push({ index: out.length, x, y: heightAt(x, z), z, s: 0.85 + rand() * 0.35, kind: 2, color });
    }
    // Cactus repartidos por las dunas (no en las mesetas ni en la pista).
    const cacti = COUNTS[quality].cacti;
    const cStart = out.length;
    guard = 0;
    while (out.length < cStart + cacti && guard++ < 20000) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * (DESERT.radius - 8);
      const x = DESERT.center[0] + Math.cos(a) * r;
      const z = DESERT.center[1] + Math.sin(a) * r;
      if (desertWeight(x, z) < 0.9 || effectiveRadius(x, z) > BEACH_START - 6 || !isFreeSpot(x, z, 2)) continue;
      if (Math.hypot(x - OASIS.position[0], z - OASIS.position[1]) < OASIS.plaza + 4) continue;
      const y = heightAt(x, z);
      if (y > DESERT.floor + 7) continue;
      if (out.some((t) => Math.hypot(t.x - x, t.z - z) < 6)) continue;
      const color = new Color(rand() < 0.5 ? "#4f8f3e" : "#5d9c48");
      out.push({ index: out.length, x, y, z, s: 0.75 + rand() * 0.6, kind: 3, color });
    }
    return out;
  }, [quality]);
}

function useInstances(ref: React.RefObject<InstancedMesh | null>, count: number, fill: (o: Object3D, i: number) => Color | void) {
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const o = new Object3D();
    for (let i = 0; i < count; i++) {
      o.position.set(0, 0, 0);
      o.rotation.set(0, 0, 0);
      o.scale.set(1, 1, 1);
      const color = fill(o, i);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      if (color) mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  });
}

const hide = (o: Object3D) => o.scale.set(0, 0, 0);

function Trees({ trees }: { trees: TreeData[] }) {
  const broken = useWorld((s) => s.brokenTrees);
  const trunks = useRef<InstancedMesh>(null);
  const pines = useRef<InstancedMesh>(null);
  const round = useRef<InstancedMesh>(null);
  const palmTrunks = useRef<InstancedMesh>(null);
  const palmCrowns = useRef<InstancedMesh>(null);
  const cacti = useRef<InstancedMesh>(null);
  const woodList = useMemo(() => trees.filter((t) => t.kind <= 1), [trees]);
  const pineList = useMemo(() => trees.filter((t) => t.kind === 0), [trees]);
  const roundList = useMemo(() => trees.filter((t) => t.kind === 1), [trees]);
  const palmList = useMemo(() => trees.filter((t) => t.kind === 2), [trees]);
  const cactusList = useMemo(() => trees.filter((t) => t.kind === 3), [trees]);

  // Las palmeras se inclinan un poco (cada una hacia un lado); la copa sigue a la punta del tronco.
  const lean = (t: TreeData) => ({ rx: Math.sin(t.x * 1.7) * 0.16, rz: Math.cos(t.z * 1.3) * 0.16 });
  useInstances(palmTrunks, palmList.length, (o, i) => {
    const t = palmList[i]!;
    const { rx, rz } = lean(t);
    o.position.set(t.x, t.y, t.z);
    o.rotation.set(rx, 0, rz);
    o.scale.setScalar(t.s);
    if (broken.has(t.index)) hide(o);
  });
  useInstances(palmCrowns, palmList.length, (o, i) => {
    const t = palmList[i]!;
    const { rx, rz } = lean(t);
    const h = 6 * t.s;
    // Punta del tronco tras inclinarlo (rotación X y luego Z, en orden XYZ).
    o.position.set(t.x - Math.sin(rz) * h, t.y + Math.cos(rx) * Math.cos(rz) * h, t.z + Math.sin(rx) * Math.cos(rz) * h);
    o.rotation.set(rx, t.x, rz);
    o.scale.setScalar(t.s);
    if (broken.has(t.index)) hide(o);
    return t.color;
  });
  useInstances(cacti, cactusList.length, (o, i) => {
    const t = cactusList[i]!;
    o.position.set(t.x, t.y - 0.1, t.z);
    o.rotation.y = t.x * 3.1;
    o.scale.setScalar(t.s);
    if (broken.has(t.index)) hide(o);
    return t.color;
  });

  useInstances(trunks, woodList.length, (o, i) => {
    const t = woodList[i]!;
    o.position.set(t.x, t.y + 1.1 * t.s, t.z);
    o.scale.set(t.s, t.s, t.s);
    if (broken.has(t.index)) hide(o);
  });
  useInstances(pines, pineList.length, (o, i) => {
    const t = pineList[i]!;
    o.position.set(t.x, t.y + 3.6 * t.s, t.z);
    o.rotation.y = t.x;
    o.scale.set(t.s, t.s, t.s);
    if (broken.has(t.index)) hide(o);
    return t.color;
  });
  useInstances(round, roundList.length, (o, i) => {
    const t = roundList[i]!;
    o.position.set(t.x, t.y + 3.4 * t.s, t.z);
    o.rotation.set(t.z, t.x, 0);
    o.scale.set(t.s * 1.05, t.s * 1.15, t.s * 1.05);
    if (broken.has(t.index)) hide(o);
    return t.color;
  });

  return (
    <group>
      <instancedMesh ref={trunks} args={[trunkGeo, trunkMat, woodList.length]} castShadow receiveShadow />
      <instancedMesh ref={palmTrunks} args={[palmTrunkGeo, palmTrunkMat, palmList.length]} castShadow />
      <instancedMesh ref={palmCrowns} args={[palmCrownGeo, undefined, palmList.length]} castShadow>
        <meshStandardMaterial flatShading roughness={0.85} />
      </instancedMesh>
      <instancedMesh ref={cacti} args={[cactusGeo, undefined, cactusList.length]} castShadow receiveShadow>
        <meshStandardMaterial flatShading roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={pines} args={[pineGeo, undefined, pineList.length]} castShadow receiveShadow>
        <meshStandardMaterial flatShading roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={round} args={[roundGeo, undefined, roundList.length]} castShadow receiveShadow>
        <meshStandardMaterial flatShading roughness={0.9} />
      </instancedMesh>
    </group>
  );
}

/** Objeto 3D de un árbol suelto (para cuando lo derriban). Origen en la base. */
function buildTree(t: TreeData): Object3D {
  const g = new Group();
  if (t.kind === 2) {
    const trunk = new Mesh(palmTrunkGeo, palmTrunkMat);
    const crown = new Mesh(palmCrownGeo, new MeshStandardMaterial({ color: t.color, flatShading: true, roughness: 0.85 }));
    crown.position.y = 6;
    trunk.castShadow = crown.castShadow = true;
    g.add(trunk, crown);
    g.scale.setScalar(t.s);
    return g;
  }
  if (t.kind === 3) {
    const body = new Mesh(cactusGeo, new MeshStandardMaterial({ color: t.color, flatShading: true, roughness: 0.9 }));
    body.castShadow = true;
    g.add(body);
    g.scale.setScalar(t.s);
    return g;
  }
  const trunk = new Mesh(trunkGeo, trunkMat);
  trunk.position.y = 1.1;
  trunk.castShadow = true;
  const top = new Mesh(t.kind === 0 ? pineGeo : roundGeo, new MeshStandardMaterial({ color: t.color, flatShading: true, roughness: 0.9 }));
  top.position.y = t.kind === 0 ? 3.6 : 3.4;
  top.castShadow = true;
  g.add(trunk, top);
  g.scale.setScalar(t.s);
  return g;
}

function buildLamp(): Object3D {
  const g = new Group();
  const post = new Mesh(postGeo, postMat);
  post.position.y = 2.2;
  post.castShadow = true;
  const bulb = new Mesh(bulbGeo, deadBulbMat);
  bulb.position.y = 4.6;
  g.add(post, bulb);
  return g;
}

/** Si el coche va rápido, el objeto se derriba y el coche sigue con parte de su velocidad. */
function tryBreak(payload: CollisionEnterPayload, minSpeed: number, onBreak: (dirX: number, dirZ: number, speed: number) => void) {
  if (payload.other.rigidBodyObject?.name !== "car") return;
  // Árboles y farolas: golpe blando, el coche apenas se daña aunque no los derribe.
  carState.softHitUntil = performance.now() + 300;
  const v = carState.velocity;
  const speed = Math.hypot(v.x, v.z);
  if (speed < minSpeed) return;
  carState.smashed = true;
  const keep = 0.65;
  payload.other.rigidBody?.setLinvel({ x: v.x * keep, y: Math.max(v.y, 0), z: v.z * keep }, true);
  onBreak(v.x / speed, v.z / speed, speed);
}

/** Colisiones de troncos y farolas: un cuerpo fijo cada grupo; al romperse se convierten en piezas con física. */
export function BreakableColliders({ trees }: { trees: TreeData[] }) {
  const brokenTrees = useWorld((s) => s.brokenTrees);
  // Modo ?debug: exponer los árboles para pruebas automáticas.
  useEffect(() => {
    const dbg = (window as unknown as { __cv?: Record<string, unknown> }).__cv;
    if (dbg) dbg.trees = trees;
  }, [trees]);
  const brokenLamps = useWorld((s) => s.brokenLamps);

  /** Derriba un árbol (golpe propio o aviso de otro jugador). speed 0: solo desaparece (al entrar a la sala). */
  const fellTree = (t: TreeData, dx: number, dz: number, speed: number) => {
    const w = useWorld.getState();
    if (!w.breakTree(t.index)) return;
    shareBreak("tree", t.index, dx, dz, speed);
    if (speed <= 0) return;
    emitParticles({ kind: "smoke", position: { x: t.x, y: t.y + 1, z: t.z }, count: 10, spread: 1.5, speedJitter: 1.5, size: [0.4, 0.8], color: "#c9b48f" });
    emitParticles({ kind: "smoke", position: { x: t.x, y: t.y + 3.5 * t.s, z: t.z }, count: 8, spread: 2, speedJitter: 2, size: [0.25, 0.45], color: `#${t.color.getHexString()}` });
    w.addDebris({
      object: buildTree(t),
      position: [t.x, t.y + 0.05, t.z],
      quaternion: [0, 0, 0, 1],
      linvel: [dx * speed * 0.35, 1.5, dz * speed * 0.35],
      // Vuelca en la dirección del golpe.
      angvel: [dz * speed * 0.18, (Math.random() - 0.5) * 1.5, -dx * speed * 0.18],
      mass: 40,
      ttl: 0,
      collider: "hull",
    });
  };

  const breakLampAt = (i: number, dx: number, dz: number, speed: number) => {
    const l = LAMPS[i];
    const w = useWorld.getState();
    if (!l || !w.breakLamp(i)) return;
    shareBreak("lamp", i, dx, dz, speed);
    if (speed <= 0) return;
    emitParticles({ kind: "fire", position: { x: l.x, y: 4.6, z: l.z }, count: 16, speedJitter: 3, velocity: { x: 0, y: 1, z: 0 }, gravity: 10, size: [0.05, 0.1], life: [0.3, 0.7], grow: 0.2, color: "#ffe39a" });
    w.addDebris({
      object: buildLamp(),
      position: [l.x, 0.05, l.z],
      quaternion: [0, 0, 0, 1],
      linvel: [dx * speed * 0.5, 2, dz * speed * 0.5],
      angvel: [dz * speed * 0.35, 0, -dx * speed * 0.35],
      mass: 15,
      ttl: 0,
      collider: "cuboid",
    });
  };

  // Avisos de otros jugadores de la sala.
  const byIndex = useMemo(() => new Map(trees.map((t) => [t.index, t])), [trees]);
  useEffect(
    () =>
      registerBreaker("tree", (i, dx, dz, speed) => {
        const t = byIndex.get(i);
        if (t) fellTree(t, dx, dz, speed);
      }),
    [byIndex],
  );
  useEffect(() => registerBreaker("lamp", breakLampAt), []);

  const onTree = (t: TreeData) => (payload: CollisionEnterPayload) => tryBreak(payload, BREAK_SPEED.tree, (dx, dz, speed) => fellTree(t, dx, dz, speed));
  const onLamp = (i: number) => (payload: CollisionEnterPayload) => tryBreak(payload, BREAK_SPEED.lamp, (dx, dz, speed) => breakLampAt(i, dx, dz, speed));

  return (
    <>
      <RigidBody type="fixed" colliders={false} name="trees">
        {trees
          .filter((t) => !brokenTrees.has(t.index))
          .map((t) => (
            <CylinderCollider key={t.index} args={[2, (t.kind === 2 ? 0.3 : t.kind === 3 ? 0.38 : 0.45) * t.s]} position={[t.x, t.y + 2, t.z]} onCollisionEnter={onTree(t)} />
          ))}
      </RigidBody>
      <RigidBody type="fixed" colliders={false} name="lamps">
        {LAMPS.map((l, i) =>
          brokenLamps.has(i) ? null : <CylinderCollider key={i} args={[2.2, 0.18]} position={[l.x, 2.2, l.z]} onCollisionEnter={onLamp(i)} />,
        )}
      </RigidBody>
    </>
  );
}

function RocksAndBushes() {
  const quality = useGame((s) => s.quality);
  const { rocks, bushes } = COUNTS[quality];
  const rockRef = useRef<InstancedMesh>(null);
  const bushRef = useRef<InstancedMesh>(null);

  const data = useMemo(() => {
    const rand = seededRandom(31);
    const pick = (n: number, minR: number, maxR: number) => {
      const out: { x: number; y: number; z: number; s: number; r: number }[] = [];
      let guard = 0;
      while (out.length < n && guard++ < 10000) {
        const a = rand() * Math.PI * 2;
        const r = minR + rand() * (maxR - minR);
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        if (r < ISLAND_RADIUS - 6 && !isFreeSpot(x, z)) continue;
        out.push({ x, y: heightAt(x, z), z, s: 0.4 + rand() * 1.1, r: rand() * 6 });
      }
      return out;
    };
    return { rocks: [...pick(Math.floor(rocks * 0.6), ISLAND_RADIUS - 2, ISLAND_RADIUS + 6), ...pick(Math.ceil(rocks * 0.4), 25, ISLAND_RADIUS - 10)], bushes: pick(bushes, 20, ISLAND_RADIUS - 6) };
  }, [rocks, bushes]);

  const bushColors = useMemo(() => ["#ff6b8b", "#ffd23f", "#b388ff", "#ffffff", "#5cc35a"].map((c) => new Color(c)), []);

  useInstances(rockRef, data.rocks.length, (o, i) => {
    const r = data.rocks[i]!;
    o.position.set(r.x, r.y + 0.2 * r.s, r.z);
    o.rotation.set(r.r, r.r * 2, 0);
    o.scale.set(r.s * 1.6, r.s, r.s * 1.3);
  });
  useInstances(bushRef, data.bushes.length, (o, i) => {
    const b = data.bushes[i]!;
    o.position.set(b.x, b.y + 0.25, b.z);
    o.scale.setScalar(0.3 + b.s * 0.35);
    return bushColors[i % bushColors.length];
  });

  return (
    <group>
      <instancedMesh ref={rockRef} args={[undefined, undefined, data.rocks.length]} castShadow receiveShadow>
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#a59bb0" flatShading roughness={1} />
      </instancedMesh>
      <instancedMesh ref={bushRef} args={[undefined, undefined, data.bushes.length]}>
        <icosahedronGeometry args={[1, 0]} />
        <meshStandardMaterial flatShading roughness={0.8} />
      </instancedMesh>
    </group>
  );
}

/** Farolas instanciadas: bombillas emisivas que recoge el bloom. Las rotas se ocultan. */
function Lamps() {
  const broken = useWorld((s) => s.brokenLamps);
  const posts = useRef<InstancedMesh>(null);
  const bulbs = useRef<InstancedMesh>(null);

  useInstances(posts, LAMPS.length, (o, i) => {
    const l = LAMPS[i]!;
    o.position.set(l.x, 2.2, l.z);
    if (broken.has(i)) hide(o);
  });
  useInstances(bulbs, LAMPS.length, (o, i) => {
    const l = LAMPS[i]!;
    o.position.set(l.x, 4.6, l.z);
    if (broken.has(i)) hide(o);
  });
  const shades = useRef<InstancedMesh>(null);
  useInstances(shades, LAMPS.length, (o, i) => {
    const l = LAMPS[i]!;
    o.position.set(l.x, 4.85, l.z);
    if (broken.has(i)) hide(o);
  });
  // Resplandor suave en el suelo bajo cada farola.
  const pools = useRef<InstancedMesh>(null);
  useInstances(pools, LAMPS.length, (o, i) => {
    const l = LAMPS[i]!;
    o.position.set(l.x, 0.08, l.z);
    if (broken.has(i)) hide(o);
  });
  // Halos de las bombillas: miran siempre a la cámara.
  const halos = useRef<InstancedMesh>(null);
  const dummy = useMemo(() => new Object3D(), []);

  useMemo(() => {
    const tex = glowTexture();
    poolMat.map = tex;
    haloMat.map = tex;
    poolMat.needsUpdate = true;
    haloMat.needsUpdate = true;
  }, []);

  useFrame(({ camera }) => {
    const n = envState.night;
    bulbMat.emissiveIntensity = 2 + n * 9;
    poolMat.opacity = n * 0.55;
    haloMat.opacity = n * 0.85;
    if (pools.current) pools.current.visible = n > 0.01;
    const h = halos.current;
    if (!h) return;
    h.visible = n > 0.01;
    if (!h.visible) return;
    for (let i = 0; i < LAMPS.length; i++) {
      const l = LAMPS[i]!;
      dummy.position.set(l.x, 4.55, l.z);
      dummy.quaternion.copy(camera.quaternion);
      dummy.scale.setScalar(broken.has(i) ? 0 : 1);
      dummy.updateMatrix();
      h.setMatrixAt(i, dummy.matrix);
    }
    h.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh ref={posts} args={[postGeo, postMat, LAMPS.length]} castShadow />
      <instancedMesh ref={shades} args={[shadeGeo, shadeMat, LAMPS.length]} castShadow />
      <instancedMesh ref={bulbs} args={[bulbGeo, bulbMat, LAMPS.length]} />
      <instancedMesh ref={pools} args={[poolGeo, poolMat, LAMPS.length]} renderOrder={1} />
      <instancedMesh ref={halos} args={[haloGeo, haloMat, LAMPS.length]} renderOrder={2} frustumCulled={false} />
      <LampLights />
    </group>
  );
}

/**
 * Luz real de las farolas: un grupo fijo de PointLights que se asigna a las farolas más
 * cercanas al coche (cantidad fija = sin recompilar shaders). Iluminan suelo, coche y objetos.
 */
const LAMP_LIGHTS: Record<Quality, number> = { high: 8, medium: 4, low: 0 };

function LampLights() {
  const quality = useGame((s) => s.quality);
  const broken = useWorld((s) => s.brokenLamps);
  const count = LAMP_LIGHTS[quality];
  const lights = useRef<(PointLight | null)[]>([]);
  const acc = useRef(1);
  const targets = useRef<number[]>([]);

  useFrame((_, dt) => {
    const n = envState.night;
    acc.current += dt;
    // Reasignar a las farolas más cercanas 4 veces por segundo.
    if (acc.current > 0.25) {
      acc.current = 0;
      const { x, z } = carState.position;
      targets.current = LAMPS.map((l, i) => ({ i, d: (l.x - x) ** 2 + (l.z - z) ** 2 }))
        .filter((e) => !broken.has(e.i))
        .sort((a, b) => a.d - b.d)
        .slice(0, count)
        .map((e) => e.i);
    }
    lights.current.forEach((pl, k) => {
      if (!pl) return;
      const idx = targets.current[k];
      if (idx === undefined || n < 0.01) {
        pl.intensity = 0;
        return;
      }
      const l = LAMPS[idx]!;
      pl.position.set(l.x, 4.4, l.z);
      // Atenuar las más lejanas del grupo para que no "salten" al reasignarse.
      const d = Math.hypot(l.x - carState.position.x, l.z - carState.position.z);
      const fade = 1 - Math.min(1, Math.max(0, (d - 45) / 25));
      pl.intensity = 140 * n * fade;
    });
  });

  return (
    <>
      {Array.from({ length: count }, (_, k) => (
        <pointLight key={k} ref={(el) => void (lights.current[k] = el)} color={LAMP_LIGHT_COLOR} intensity={0} distance={20} decay={1.7} />
      ))}
    </>
  );
}

/** Nubes low-poly que giran lentamente alrededor de la isla. */
function Clouds() {
  const group = useRef<Group>(null);
  const ref = useRef<InstancedMesh>(null);
  const puffs = useMemo(() => {
    const rand = seededRandom(5);
    const out: { x: number; y: number; z: number; s: number }[] = [];
    for (let c = 0; c < 22; c++) {
      const a = rand() * Math.PI * 2;
      const r = 60 + rand() * 220;
      const cx = Math.cos(a) * r;
      const cz = Math.sin(a) * r;
      const cy = 55 + rand() * 35;
      const n = 3 + Math.floor(rand() * 3);
      for (let p = 0; p < n; p++) out.push({ x: cx + (p - n / 2) * 4.5, y: cy + rand() * 2, z: cz + (rand() - 0.5) * 5, s: 3.5 + rand() * 3 });
    }
    return out;
  }, []);

  useInstances(ref, puffs.length, (o, i) => {
    const p = puffs[i]!;
    o.position.set(p.x, p.y, p.z);
    o.scale.set(p.s * 1.3, p.s * 0.8, p.s);
  });

  const mat = useRef<MeshStandardMaterial>(null);
  const day = useMemo(() => new Color("#ffffff"), []);
  const night = useMemo(() => new Color("#3d4670"), []);
  useFrame((_, dt) => {
    if (group.current) group.current.rotation.y += dt * 0.006;
    // Nubes más oscuras y sin brillo de noche.
    if (mat.current) {
      mat.current.color.copy(day).lerp(night, envState.night);
      mat.current.emissiveIntensity = 0.35 * (1 - envState.night);
    }
  });

  return (
    <group ref={group}>
      <instancedMesh ref={ref} args={[undefined, undefined, puffs.length]}>
        <icosahedronGeometry args={[1, 1]} />
        <meshStandardMaterial ref={mat} color="#ffffff" emissive="#ffe8d6" emissiveIntensity={0.35} flatShading roughness={1} fog={false} />
      </instancedMesh>
    </group>
  );
}

export function NatureVisuals({ trees }: { trees: TreeData[] }) {
  return (
    <>
      <Trees trees={trees} />
      <RocksAndBushes />
      <Lamps />
      <Clouds />
    </>
  );
}
