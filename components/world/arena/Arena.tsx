"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { CuboidCollider, CylinderCollider, HeightfieldCollider, RigidBody } from "@react-three/rapier";
import { Text } from "@react-three/drei";
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  DodecahedronGeometry,
  InstancedMesh,
  MeshStandardMaterial,
  NearestFilter,
  Object3D,
  PlaneGeometry,
  SRGBColorSpace,
} from "three";
import { ARENA, ARENA_GRID, ARENA_HALF, arenaGrid, arenaHash, arenaHeight, arenaRoadDistance, arenaTracks, biomeWeights, ensureArena, type ArenaTrack, type Biome } from "@/lib/arena";
import { FONT } from "../Props";

/**
 * Mundo de carreras (ver lib/arena): terreno, caminos, vegetación, gradas, señales de curva y agua.
 * La física es un heightfield con la misma rejilla que heightAt, muros en el borde y troncos/rocas.
 */

const ROAD_COLOR: Record<Biome, string> = { bosque: "#8a6845", canon: "#c98a52", montana: "#3b3a44" };

// ── Vegetación (posiciones deterministas, fuera del camino) ─────────

interface Plant {
  x: number;
  z: number;
  y: number;
  s: number;
  kind: "pino" | "cactus" | "roca" | "nevada";
}

function plants(): Plant[] {
  ensureArena();
  const out: Plant[] = [];
  const step = 13;
  for (let lz = -ARENA_HALF + 30; lz < ARENA_HALF - 30; lz += step)
    for (let lx = -ARENA_HALF + 30; lx < ARENA_HALF - 30; lx += step) {
      const r = arenaHash(lx * 0.37, lz * 0.73);
      const x = lx + (arenaHash(lx, lz) - 0.5) * step * 0.9 + ARENA.center[0];
      const z = lz + (arenaHash(lz, lx) - 0.5) * step * 0.9 + ARENA.center[1];
      const d = arenaRoadDistance(x, z);
      if (d < ARENA.road + 13) continue;
      const w = biomeWeights(lx, lz);
      const y = arenaHeight(x, z);
      let kind: Plant["kind"] | null = null;
      if (w.bosque > 0.6 && r < 0.5) kind = "pino";
      else if (w.canon > 0.6 && r < 0.09) kind = "cactus";
      else if (w.canon > 0.6 && r < 0.13) kind = "roca";
      else if (w.montana > 0.6 && r < 0.14) kind = y > 26 ? "nevada" : "roca";
      else if (w.montana > 0.6 && r < 0.24 && y < 24) kind = "pino";
      if (!kind) continue;
      out.push({ x, z, y, s: 0.8 + arenaHash(x, z) * 0.7, kind });
    }
  return out;
}

const trunkGeo = new CylinderGeometry(0.25, 0.35, 2.4, 6).translate(0, 1.2, 0);
const pineGeo = new ConeGeometry(2.1, 5.5, 7).translate(0, 4.6, 0);
const cactusGeo = new CylinderGeometry(0.45, 0.55, 4, 7).translate(0, 2, 0);
const rockGeo = new DodecahedronGeometry(2.2, 0);

function Instances({ items, geo, mat, y = 0, scale = 1, cast = true }: { items: Plant[]; geo: BufferGeometry; mat: MeshStandardMaterial; y?: number; scale?: number; cast?: boolean }) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new Object3D();
    items.forEach((p, i) => {
      o.position.set(p.x, p.y + y, p.z);
      o.rotation.set(0, arenaHash(p.x, p.z) * 6.28, 0);
      o.scale.setScalar(p.s * scale);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [items, y, scale]);
  if (items.length === 0) return null;
  return <instancedMesh ref={ref} args={[geo, mat, items.length]} castShadow={cast} receiveShadow />;
}

// ── Terreno ──────────────────────────────────────────────────────

function ArenaGround() {
  const geometry = useMemo(() => {
    const grid = arenaGrid();
    const step = 2; // una de cada dos filas de la rejilla (5 m)
    const n = Math.floor((ARENA_GRID - 1) / step);
    const g = new PlaneGeometry(ARENA.size, ARENA.size, n, n).rotateX(-Math.PI / 2);
    const pos = g.getAttribute("position") as BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const grass = new Color("#6fbf55");
    const grassDark = new Color("#4f9a43");
    const sand = new Color("#e2a565");
    const sandDark = new Color("#c9824a");
    const rock = new Color("#8d8a93");
    const snow = new Color("#f3f6fb");
    const dirt = new Color("#9b7550");
    const c = new Color();
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const col = Math.round((lx + ARENA_HALF) / ARENA.cell);
      const row = Math.round((lz + ARENA_HALF) / ARENA.cell);
      const h = grid[row * ARENA_GRID + col]!;
      pos.setY(i, h);
      const w = biomeWeights(lx, lz);
      const r = arenaHash(lx * 0.11, lz * 0.13);
      c.setRGB(0, 0, 0);
      c.add(grass.clone().lerp(grassDark, r).multiplyScalar(w.bosque));
      c.add(sand.clone().lerp(sandDark, r * 0.8 + Math.max(0, h - 10) / 30).multiplyScalar(w.canon));
      const mont = rock.clone().lerp(snow, Math.min(1, Math.max(0, (h - 24) / 8)));
      c.add(mont.multiplyScalar(w.montana));
      // Arcén y bermas: tierra pisada junto al camino.
      const d = arenaRoadDistance(lx + ARENA.center[0], lz + ARENA.center[1]);
      if (d < ARENA.road + 9) c.lerp(dirt, 0.55 * (1 - Math.max(0, d - ARENA.road) / 9));
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    g.setAttribute("color", new BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g.toNonIndexed();
  }, []);
  useMemo(() => geometry.computeVertexNormals(), [geometry]);
  return (
    <mesh geometry={geometry} position={[ARENA.center[0], 0, ARENA.center[1]]} receiveShadow>
      <meshStandardMaterial vertexColors flatShading roughness={0.95} />
    </mesh>
  );
}

/** Cinta del camino con rampas a rayas y líneas blancas en el asfalto. */
function roadGeometry(tr: ArenaTrack, half: number, lift: number, color: (i: number, side: number) => Color) {
  const n = tr.path.length;
  const cols = 5;
  const pos = new Float32Array(n * cols * 3);
  const col = new Float32Array(n * cols * 3);
  for (let i = 0; i < n; i++) {
    const a = tr.path[(i - 1 + n) % n]!;
    const b = tr.path[(i + 1) % n]!;
    let tx = b[0] - a[0];
    let tz = b[1] - a[1];
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    const nx = tz;
    const nz = -tx;
    for (let k = 0; k < cols; k++) {
      const side = -1 + (2 * k) / (cols - 1);
      const x = tr.path[i]![0] + nx * side * half;
      const z = tr.path[i]![1] + nz * side * half;
      const j = (i * cols + k) * 3;
      pos[j] = x;
      pos[j + 1] = Math.max(arenaHeight(x, z), tr.pathH[i]! - 0.05) + lift;
      pos[j + 2] = z;
      const c = color(i, side);
      col[j] = c.r;
      col[j + 1] = c.g;
      col[j + 2] = c.b;
    }
  }
  const index: number[] = [];
  for (let i = 0; i < n; i++) {
    const i2 = (i + 1) % n;
    for (let k = 0; k < cols - 1; k++) {
      const a = i * cols + k;
      const b = i2 * cols + k;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("color", new BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function Road({ tr }: { tr: ArenaTrack }) {
  const geo = useMemo(() => {
    const base = new Color(ROAD_COLOR[tr.biome]);
    const dark = base.clone().multiplyScalar(0.88);
    const yellow = new Color("#ffc21a");
    const black = new Color("#1d1b24");
    const n = tr.path.length;
    const steps = 4;
    const onJump = (i: number) => tr.jumps.some((j) => (j - i + n) % n <= steps);
    return roadGeometry(tr, ARENA.road, 0.12, (i, side) => {
      if (onJump(i)) return i % 2 === 0 ? yellow : black;
      return Math.abs(side) > 0.6 ? dark : base;
    });
  }, [tr]);
  const lines = useMemo(() => {
    if (tr.biome !== "montana") return null;
    const white = new Color("#f4f1ea");
    // Bordes blancos continuos: dos cintas finas.
    return [-1, 1].map((s) => {
      const g = roadGeometry({ ...tr, path: tr.path.map((p, i) => offset(tr, i, s * (ARENA.road - 0.6))) }, 0.22, 0.16, () => white);
      return g;
    });
  }, [tr]);
  return (
    <>
      <mesh geometry={geo} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.9} side={DoubleSide} />
      </mesh>
      {lines?.map((g, i) => (
        <mesh key={i} geometry={g}>
          <meshStandardMaterial vertexColors roughness={0.6} />
        </mesh>
      ))}
    </>
  );
}

function offset(tr: ArenaTrack, i: number, d: number): [number, number] {
  const n = tr.path.length;
  const a = tr.path[(i - 1 + n) % n]!;
  const b = tr.path[(i + 1) % n]!;
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [tr.path[i]![0] + ((b[1] - a[1]) / l) * d, tr.path[i]![1] - ((b[0] - a[0]) / l) * d];
}

// ── Salida: línea a cuadros, arco y gradas ───────────────────────

function checkerTexture() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 16;
  const ctx = c.getContext("2d")!;
  for (let x = 0; x < 16; x++)
    for (let y = 0; y < 4; y++) {
      ctx.fillStyle = (x + y) % 2 ? "#111" : "#fff";
      ctx.fillRect(x * 4, y * 4, 4, 4);
    }
  const t = new CanvasTexture(c);
  t.magFilter = NearestFilter;
  t.colorSpace = SRGBColorSpace;
  return t;
}

const crowdColors = ["#ff6b5b", "#4f8cff", "#ffb020", "#22c38e", "#c86bff", "#ffffff"];

function StartArea({ tr }: { tr: ArenaTrack }) {
  const checker = useMemo(() => checkerTexture(), []);
  const [sx, sz] = tr.start.position;
  const yaw = tr.start.yaw;
  const y = tr.pathH[0]!;
  const crowd = useRef<InstancedMesh>(null);
  const COUNT = 90;
  useLayoutEffect(() => {
    const m = crowd.current;
    if (!m) return;
    const o = new Object3D();
    const c = new Color();
    for (let i = 0; i < COUNT; i++) {
      const row = i % 3;
      const k = Math.floor(i / 3);
      o.position.set(-14 + k * 0.95 + (arenaHash(i, 3) - 0.5) * 0.3, 1.35 + row * 1.1, row * 1.4 + 0.2);
      o.scale.set(1, 0.8 + arenaHash(i, 7) * 0.4, 1);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, c.set(crowdColors[i % crowdColors.length]!));
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, []);
  return (
    <group position={[sx, y, sz]} rotation={[0, yaw, 0]}>
      {/* Línea de salida / meta */}
      <mesh position={[0, 0.2, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[ARENA.road * 2, 2.2]} />
        <meshStandardMaterial map={checker} roughness={0.8} />
      </mesh>
      {/* Arco */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (ARENA.road + 1.2), 3.6, 0]} castShadow>
          <boxGeometry args={[0.7, 7.2, 0.7]} />
          <meshStandardMaterial color="#16121f" />
        </mesh>
      ))}
      <mesh position={[0, 7.4, 0]} castShadow>
        <boxGeometry args={[ARENA.road * 2 + 3.2, 1.6, 0.5]} />
        <meshStandardMaterial color="#ff6b5b" />
      </mesh>
      {[0, Math.PI].map((r) => (
        <Text key={r} font={FONT} fontSize={1.05} position={[0, 7.4, 0]} rotation={[0, r, 0]} translate-z={0.28} color="#fff" anchorX="center" anchorY="middle">
          {`${tr.emoji} ${tr.name.toUpperCase()}`}
        </Text>
      ))}
      {/* Gradas con público a la derecha de la salida */}
      <group position={[ARENA.road + 9, 0, 6]} rotation={[0, -Math.PI / 2, 0]}>
        {[0, 1, 2].map((row) => (
          <mesh key={row} position={[0, 0.5 + row * 1.1, row * 1.4]} castShadow receiveShadow>
            <boxGeometry args={[30, 1 + row * 0, 1.4]} />
            <meshStandardMaterial color={row % 2 ? "#d9d3c7" : "#c4bdb0"} />
          </mesh>
        ))}
        <mesh position={[0, 5.6, 4.2]}>
          <boxGeometry args={[31, 0.3, 5]} />
          <meshStandardMaterial color="#4f8cff" />
        </mesh>
        <instancedMesh ref={crowd} args={[undefined, undefined, COUNT]}>
          <boxGeometry args={[0.6, 0.9, 0.5]} />
          <meshStandardMaterial roughness={0.8} />
        </instancedMesh>
      </group>
    </group>
  );
}

// ── Señales de curva (chevrons rojo/blanco al exterior) ───────────

function chevronTexture() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#e8392b";
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = "#fff";
  for (let k = 0; k < 3; k++) {
    ctx.beginPath();
    const x = 16 + k * 36;
    ctx.moveTo(x, 8);
    ctx.lineTo(x + 22, 32);
    ctx.lineTo(x, 56);
    ctx.lineTo(x + 10, 56);
    ctx.lineTo(x + 32, 32);
    ctx.lineTo(x + 10, 8);
    ctx.fill();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function CurveSigns({ tr }: { tr: ArenaTrack }) {
  const tex = useMemo(() => chevronTexture(), []);
  const signs = useMemo(() => {
    const n = tr.path.length;
    const out: { x: number; z: number; y: number; yaw: number; flip: boolean }[] = [];
    let last = -99;
    for (let i = 0; i < n; i++) {
      const a = tr.path[(i - 5 + n) % n]!;
      const b = tr.path[i]!;
      const c = tr.path[(i + 5) % n]!;
      const h1 = Math.atan2(b[0] - a[0], b[1] - a[1]);
      const h2 = Math.atan2(c[0] - b[0], c[1] - b[1]);
      let turn = h2 - h1;
      while (turn > Math.PI) turn -= Math.PI * 2;
      while (turn < -Math.PI) turn += Math.PI * 2;
      if (Math.abs(turn) < 0.42 || i - last < 5) continue;
      last = i;
      // Exterior de la curva.
      const side = turn > 0 ? 1 : -1;
      const p = offset(tr, i, side * (ARENA.road + 7));
      out.push({ x: p[0], z: p[1], y: arenaHeight(p[0], p[1]), yaw: h1 + Math.PI, flip: turn > 0 });
    }
    return out;
  }, [tr]);
  return (
    <>
      {signs.map((s, i) => (
        <group key={i} position={[s.x, s.y, s.z]} rotation={[0, s.yaw, 0]}>
          <mesh position={[0, 1.6, 0]}>
            <planeGeometry args={[3.2, 1.6]} />
            <meshStandardMaterial map={tex} side={DoubleSide} roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.6, -0.05]} scale={[s.flip ? -1 : 1, 1, 1]}>
            <boxGeometry args={[0.15, 1.2, 0.15]} />
            <meshStandardMaterial color="#2c2838" />
          </mesh>
        </group>
      ))}
    </>
  );
}

// ── Agua de los vados ────────────────────────────────────────────

const waterMat = new MeshStandardMaterial({ color: "#3fb6d8", roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.82 });
const fordGeo = new CircleGeometry(1, 40).rotateX(-Math.PI / 2);

// ── Componentes públicos ────────────────────────────────────────

const pineMat = new MeshStandardMaterial({ color: "#2f7d46", flatShading: true, roughness: 0.9 });
const trunkMat = new MeshStandardMaterial({ color: "#6b4a2f", flatShading: true });
const cactusMat = new MeshStandardMaterial({ color: "#3f9a55", flatShading: true });
const rockMat = new MeshStandardMaterial({ color: "#8a8079", flatShading: true, roughness: 1 });
const snowRockMat = new MeshStandardMaterial({ color: "#e9eef6", flatShading: true, roughness: 0.9 });

export function ArenaVisuals() {
  const tracks = useMemo(() => Object.values(arenaTracks()), []);
  const veg = useMemo(() => plants(), []);
  const pines = useMemo(() => veg.filter((p) => p.kind === "pino"), [veg]);
  const cacti = useMemo(() => veg.filter((p) => p.kind === "cactus"), [veg]);
  const rocks = useMemo(() => veg.filter((p) => p.kind === "roca"), [veg]);
  const snowy = useMemo(() => veg.filter((p) => p.kind === "nevada"), [veg]);
  return (
    <>
      <ArenaGround />
      {tracks.map((t) => (
        <group key={t.id}>
          <Road tr={t} />
          <StartArea tr={t} />
          <CurveSigns tr={t} />
          {t.fords.map((f, i) => (
            <mesh key={i} geometry={fordGeo} material={waterMat} position={[f.position[0], f.level, f.position[1]]} scale={f.radius} />
          ))}
        </group>
      ))}
      <Instances items={pines} geo={trunkGeo} mat={trunkMat} />
      <Instances items={pines} geo={pineGeo} mat={pineMat} />
      <Instances items={cacti} geo={cactusGeo} mat={cactusMat} />
      <Instances items={rocks} geo={rockGeo} mat={rockMat} y={0.6} />
      <Instances items={snowy} geo={rockGeo} mat={snowRockMat} y={0.6} scale={1.3} />
      {/* Fondo: llanura lejana para que no se vea el vacío más allá de la cordillera. */}
      <mesh position={[ARENA.center[0], 58, ARENA.center[1]]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[ARENA_HALF * 1.35, ARENA_HALF * 6, 48]} />
        <meshStandardMaterial color="#9a958f" roughness={1} />
      </mesh>
    </>
  );
}

export function ArenaPhysics() {
  const hf = useMemo(() => {
    const g = arenaGrid();
    const G = ARENA_GRID;
    // Rapier: índice = fila + columna·(N+1); filas → Z, columnas → X.
    const heights = new Float32Array(G * G);
    for (let col = 0; col < G; col++) for (let row = 0; row < G; row++) heights[row + col * G] = g[row * G + col]!;
    return { n: G - 1, heights };
  }, []);
  const obstacles = useMemo(() => plants().filter((p) => p.kind !== "cactus" || p.s > 0.9), []);
  const W = ARENA_HALF;
  return (
    <>
      <RigidBody type="fixed" colliders={false} name="ground" position={[ARENA.center[0], 0, ARENA.center[1]]}>
        <HeightfieldCollider args={[hf.n, hf.n, hf.heights as unknown as number[], { x: ARENA.size, y: 1, z: ARENA.size }]} friction={1} />
        {[
          [0, -W],
          [0, W],
          [-W, 0],
          [W, 0],
        ].map(([x, z], i) => (
          <CuboidCollider key={i} args={i < 2 ? [W, 60, 2] : [2, 60, W]} position={[x!, 60, z!]} />
        ))}
      </RigidBody>
      <RigidBody type="fixed" colliders={false} name="trees">
        {obstacles.map((p, i) => (
          <CylinderCollider key={i} args={[2.5, p.kind === "pino" ? 0.4 * p.s : p.kind === "cactus" ? 0.5 * p.s : 1.6 * p.s]} position={[p.x, p.y + 2.5, p.z]} />
        ))}
      </RigidBody>
    </>
  );
}
