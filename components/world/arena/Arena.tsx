"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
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
import { ARENA, ARENA_HALF, arenaHash, arenaHeight, arenaHeightfield, arenaPoint, arenaStatus, arenaTracks, biomeWeights, STREAM, setArenaTrack, activeArenaTrack, type ArenaTrack, type ArenaTrackId, type Biome } from "@/lib/arena";
import { FONT } from "../Props";
import ArenaHazards from "./Hazards";
import { WaterSplash, creekMaterial } from "../Creek";
import { envState } from "@/lib/environment";

/**
 * Mundo de carreras (ver lib/arena): terreno, caminos, vegetación, gradas, señales de curva y agua.
 * La física es un heightfield con la misma rejilla que heightAt (solo la zona de la pista activa),
 * muros en su borde y troncos/rocas.
 */

/** Llanura lejana del horizonte, del color de cada mundo. */
const HORIZON: Record<Biome, string> = { bosque: "#5f8f4a", canon: "#c98a52", montana: "#9a958f", glaciar: "#cfe0ee" };
const ROAD_COLOR: Record<Biome, string> = { bosque: "#8a6845", canon: "#c98a52", montana: "#3b3a44", glaciar: "#7f9db8" };

// ── Vegetación (posiciones deterministas, fuera del camino) ─────────

interface Plant {
  x: number;
  z: number;
  y: number;
  s: number;
  kind: "pino" | "cactus" | "roca" | "nevada";
}

/** Árboles y rocas de una zona (rejilla fija de 13 m con desplazamiento pseudoaleatorio: mismas posiciones siempre). */
const plantCache = new Map<string, Plant[]>();
function plants(r: Region): Plant[] {
  const key = `${activeArenaTrack()}:${r.x0}:${r.x1}:${r.z0}:${r.z1}`;
  const hit = plantCache.get(key);
  if (hit) return hit;
  const out: Plant[] = [];
  const step = 13;
  const cx = ARENA.center[0];
  const cz = ARENA.center[1];
  for (let lz = -ARENA_HALF + 30; lz < ARENA_HALF - 30; lz += step) {
    if (lz + step < r.z0 - cz || lz - step > r.z1 - cz) continue;
    for (let lx = -ARENA_HALF + 30; lx < ARENA_HALF - 30; lx += step) {
      if (lx + step < r.x0 - cx || lx - step > r.x1 - cx) continue;
      const x = lx + (arenaHash(lx, lz) - 0.5) * step * 0.9 + cx;
      const z = lz + (arenaHash(lz, lx) - 0.5) * step * 0.9 + cz;
      if (!inRegion(r, x, z)) continue;
      const rnd = arenaHash(lx * 0.37, lz * 0.73);
      const w = biomeWeights(lx, lz);
      // Descarte barato antes de calcular la altura (la mayoría de los puntos no llevan nada).
      if (!(w.bosque > 0.6 && rnd < 0.5) && !(w.canon > 0.6 && rnd < 0.13) && !(w.montana > 0.6 && rnd < 0.24) && !(w.glaciar > 0.6 && rnd < 0.16)) continue;
      const pt = arenaPoint(x, z);
      if (pt.d < ARENA.road + 13) continue;
      const y = pt.h;
      let kind: Plant["kind"] | null = null;
      if (w.bosque > 0.6 && rnd < 0.5) kind = "pino";
      else if (w.canon > 0.6 && rnd < 0.09) kind = "cactus";
      else if (w.canon > 0.6 && rnd < 0.13) kind = "roca";
      else if (w.montana > 0.6 && rnd < 0.14) kind = y > 26 ? "nevada" : "roca";
      else if (w.montana > 0.6 && rnd < 0.24 && y < 24) kind = "pino";
      else if (w.glaciar > 0.6 && rnd < 0.09) kind = "nevada";
      else if (w.glaciar > 0.6 && rnd < 0.16) kind = "roca";
      if (!kind) continue;
      out.push({ x, z, y, s: 0.8 + arenaHash(x, z) * 0.7, kind });
    }
  }
  plantCache.set(key, out);
  return out;
}

/** Zona que se dibuja: el rectángulo de la pista activa con margen (el resto del mapa ni se monta). */
interface Region {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
function regionOf(tr: ArenaTrack, margin: number): Region {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of tr.path) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  const cx = ARENA.center[0];
  const cz = ARENA.center[1];
  return {
    x0: Math.max(cx - ARENA_HALF, x0 - margin),
    x1: Math.min(cx + ARENA_HALF, x1 + margin),
    z0: Math.max(cz - ARENA_HALF, z0 - margin),
    z1: Math.min(cz + ARENA_HALF, z1 + margin),
  };
}
const inRegion = (r: Region, x: number, z: number) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;

/** Agrupa en bloques de 160 m: así la cámara y las sombras descartan los bloques que no ve. */
function tiles(items: Plant[]): Plant[][] {
  const map = new Map<string, Plant[]>();
  for (const p of items) {
    const k = `${Math.floor(p.x / 160)}:${Math.floor(p.z / 160)}`;
    let a = map.get(k);
    if (!a) map.set(k, (a = []));
    a.push(p);
  }
  return [...map.values()];
}

const trunkGeo = new CylinderGeometry(0.25, 0.35, 2.4, 6).translate(0, 1.2, 0);
const pineGeo = new ConeGeometry(2.1, 5.5, 7).translate(0, 4.6, 0);
const cactusGeo = new CylinderGeometry(0.45, 0.55, 4, 7).translate(0, 2, 0);
const rockGeo = new DodecahedronGeometry(2.2, 0);

function TiledInstances(props: { items: Plant[]; geo: BufferGeometry; mat: MeshStandardMaterial; y?: number; scale?: number; cast?: boolean }) {
  const groups = useMemo(() => tiles(props.items), [props.items]);
  return (
    <>
      {groups.map((g, i) => (
        <Instances key={i} {...props} items={g} />
      ))}
    </>
  );
}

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

function groundGeometry(region: Region, cells: number, hole?: Region) {
  const cx = ARENA.center[0];
  const cz = ARENA.center[1];
  const w = region.x1 - region.x0;
  const d = region.z1 - region.z0;
  const nx = Math.max(1, Math.round(w / (ARENA.cell * cells)));
  const nz = Math.max(1, Math.round(d / (ARENA.cell * cells)));
  const g = new PlaneGeometry(w, d, nx, nz).rotateX(-Math.PI / 2);
  g.translate(region.x0 + w / 2 - cx, 0, region.z0 + d / 2 - cz);
  const pos = g.getAttribute("position") as BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const grass = new Color("#6fbf55");
  const grassDark = new Color("#4f9a43");
  const sand = new Color("#e2a565");
  const sandDark = new Color("#c9824a");
  const rock = new Color("#8d8a93");
  const snow = new Color("#f3f6fb");
  const dirt = new Color("#9b7550");
  const iceBlue = new Color("#a9d3ee");
  const packedSnow = new Color("#b9cad9");
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const lz = pos.getZ(i);
    // Punto exacto (sin rejilla): el terreno lejano no obliga a calcular la rejilla fina de todo el mapa.
    const pt = arenaPoint(lx + cx, lz + cz);
    const h = pt.h;
    pos.setY(i, h);
    const wgt = biomeWeights(lx, lz);
    const r = arenaHash(lx * 0.11, lz * 0.13);
    c.setRGB(0, 0, 0);
    c.add(grass.clone().lerp(grassDark, r).multiplyScalar(wgt.bosque));
    c.add(sand.clone().lerp(sandDark, r * 0.8 + Math.max(0, h - 10) / 30).multiplyScalar(wgt.canon));
    const mont = rock.clone().lerp(snow, Math.min(1, Math.max(0, (h - 24) / 8)));
    c.add(mont.multiplyScalar(wgt.montana));
    // Glaciar: nieve con vetas de hielo azul.
    if (wgt.glaciar > 0) c.add(snow.clone().lerp(iceBlue, Math.max(0, r - 0.45) * 1.4).multiplyScalar(wgt.glaciar));
    // Arcén y bermas: tierra pisada junto al camino.
    const dd = pt.d;
    if (dd < ARENA.road + 9) c.lerp(wgt.glaciar > 0.5 ? packedSnow : dirt, 0.55 * (1 - Math.max(0, dd - ARENA.road) / 9));
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new BufferAttribute(colors, 3));
  if (hole) {
    // Quitar los triángulos que tapa el terreno detallado (con un poco de solape en el borde).
    const index = g.getIndex()!;
    const keep: number[] = [];
    const inset = ARENA.cell * cells;
    for (let t = 0; t < index.count; t += 3) {
      const a = index.getX(t), b = index.getX(t + 1), c2 = index.getX(t + 2);
      const mx = (pos.getX(a) + pos.getX(b) + pos.getX(c2)) / 3 + cx;
      const mz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c2)) / 3 + cz;
      if (mx > hole.x0 + inset && mx < hole.x1 - inset && mz > hole.z0 + inset && mz < hole.z1 - inset) continue;
      keep.push(a, b, c2);
    }
    g.setIndex(keep);
  }
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  g.dispose();
  return flat;
}

/** Terreno: detallado (5 m) alrededor de la pista activa y uno grueso (20 m) para el horizonte. */
function ArenaGround({ region }: { region: Region }) {
  const detail = useMemo(() => groundGeometry(region, 2), [region]);
  const far = useMemo(() => groundGeometry({ x0: ARENA.center[0] - ARENA_HALF, x1: ARENA.center[0] + ARENA_HALF, z0: ARENA.center[1] - ARENA_HALF, z1: ARENA.center[1] + ARENA_HALF }, 8, region), [region]);
  useEffect(
    () => () => {
      detail.dispose();
      far.dispose();
    },
    [detail, far],
  );
  return (
    <>
      <mesh geometry={detail} position={[ARENA.center[0], 0, ARENA.center[1]]} receiveShadow>
        <meshStandardMaterial vertexColors flatShading roughness={0.95} />
      </mesh>
      <mesh geometry={far} position={[ARENA.center[0], 0, ARENA.center[1]]}>
        <meshStandardMaterial vertexColors flatShading roughness={1} />
      </mesh>
    </>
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
      if (onJump(i)) return Math.abs(side) > 0.6 ? black : yellow;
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
/** Lagos de lodo: agua turbia color café (el fondo es barro). */
const mudWaterMat = new MeshStandardMaterial({ color: "#9a7a45", emissive: "#3a2a12", roughness: 0.08, metalness: 0.35, transparent: true, opacity: 0.88 });
const fordGeo = new CircleGeometry(1, 40).rotateX(-Math.PI / 2);

/** Color del agua de los arroyos según el mundo: [hondo, bajo]. */
const STREAM_COLORS: Record<Biome, [string, string]> = {
  bosque: ["#2a9fc0", "#7fd6dd"],
  canon: ["#2f8f9c", "#8fcfbf"],
  montana: ["#3aa6cf", "#a3e1ee"],
  glaciar: ["#4fb2d8", "#c4eef7"],
};

/** Polilínea cada ~1.5 m para que el agua siga el cauce. */
/** [x, z, recorrido, nivel del agua] cada ~1.5 m. */
function denseStream(pts: [number, number, number][]) {
  const out: [number, number, number, number][] = [];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az, al] = pts[i - 1]!;
    const [bx, bz, bl] = pts[i]!;
    const len = Math.hypot(bx - ax, bz - az);
    const k = Math.max(1, Math.ceil(len / 1.5));
    for (let j = i === 1 ? 0 : 1; j <= k; j++) out.push([ax + ((bx - ax) * j) / k, az + ((bz - az) * j) / k, acc + (len * j) / k, al + ((bl - al) * j) / k]);
    acc += len;
  }
  return out;
}

/**
 * Arroyo de montaña que cruza la pista: agua corriendo (mismo agua que el arroyo de la isla), cauce
 * tallado en el terreno y piedras en las orillas. El camino baja a cruzarlo y el agua frena.
 */
function Stream({ f, biome }: { f: ArenaTrack["fords"][number]; biome: Biome }) {
  const pts = f.stream!;
  const geometry = useMemo(() => {
    const path = denseStream(pts);
    const pos: number[] = [];
    const flow: number[] = [];
    const side: number[] = [];
    const idx: number[] = [];
    const half = STREAM.water + 0.9;
    path.forEach(([x, z, sAcc, lv], i) => {
      const prev = path[Math.max(0, i - 1)]!;
      const next = path[Math.min(path.length - 1, i + 1)]!;
      let tx = next[0] - prev[0];
      let tz = next[1] - prev[1];
      const l = Math.hypot(tx, tz) || 1;
      tx /= l;
      tz /= l;
      for (const sd of [-1, 1]) {
        pos.push(x - tz * half * sd, lv + 0.02, z + tx * half * sd);
        flow.push(sAcc);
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
  }, [pts, f.level]);
  const material = useMemo(() => creekMaterial(...STREAM_COLORS[biome]), [biome]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useFrame((_, dt) => {
    material.uniforms.uTime!.value += Math.min(dt, 0.1);
    material.uniforms.uNight!.value = envState.night;
  });
  // Piedras de río en las orillas (fijas por arroyo).
  const stones = useMemo(() => {
    const path = denseStream(pts);
    const out: { p: [number, number, number]; s: number; r: number }[] = [];
    for (let i = 0; i < path.length; i += 2) {
      const [x, z] = path[i]!;
      const nx = path[Math.min(path.length - 1, i + 1)]!;
      const ang = Math.atan2(nx[1] - z, nx[0] - x) + Math.PI / 2;
      for (const sd of [-1, 1]) {
        const h = arenaHash(x * 3.1 + sd, z * 1.7);
        if (h < 0.35) continue;
        const d = STREAM.water + 0.6 + h * 2.4;
        const sx = x + Math.cos(ang) * d * sd;
        const sz = z + Math.sin(ang) * d * sd;
        // Nada de piedras sobre el camino.
        if (arenaPoint(sx, sz).d < ARENA.road + 2) continue;
        out.push({ p: [sx, arenaHeight(sx, sz) + 0.1, sz], s: 0.35 + h * 0.75, r: h * 9 });
      }
    }
    return out;
  }, [pts]);
  return (
    <>
      <mesh geometry={geometry} material={material} renderOrder={1} />
      {stones.map((st, i) => (
        <mesh key={i} geometry={stoneGeo} material={stoneMat} position={st.p} rotation={[st.r, st.r * 1.7, 0]} scale={[st.s * 1.3, st.s * 0.65, st.s]} castShadow receiveShadow />
      ))}
    </>
  );
}
const stoneGeo = new DodecahedronGeometry(1, 0);
const stoneMat = new MeshStandardMaterial({ color: "#a39a8c", flatShading: true, roughness: 0.9 });

// ── Componentes públicos ────────────────────────────────────────

const pineMat = new MeshStandardMaterial({ color: "#2f7d46", flatShading: true, roughness: 0.9 });
const trunkMat = new MeshStandardMaterial({ color: "#6b4a2f", flatShading: true });
const cactusMat = new MeshStandardMaterial({ color: "#3f9a55", flatShading: true });
const rockMat = new MeshStandardMaterial({ color: "#8a8079", flatShading: true, roughness: 1 });
const snowRockMat = new MeshStandardMaterial({ color: "#e9eef6", flatShading: true, roughness: 0.9 });

export function ArenaVisuals({ trackId }: { trackId: ArenaTrackId }) {
  setArenaTrack(trackId); // su propio mundo (idempotente)
  const t = arenaTracks()[trackId];
  const region = useMemo(() => regionOf(t, 330), [t]);
  const veg = useMemo(() => plants(region), [region]);
  const pines = useMemo(() => veg.filter((p) => p.kind === "pino"), [veg]);
  const cacti = useMemo(() => veg.filter((p) => p.kind === "cactus"), [veg]);
  const rocks = useMemo(() => veg.filter((p) => p.kind === "roca"), [veg]);
  const snowy = useMemo(() => veg.filter((p) => p.kind === "nevada"), [veg]);
  return (
    <>
      <ArenaGround region={region} />
      <Road tr={t} />
      <StartArea tr={t} />
      <CurveSigns tr={t} />
      {t.fords.map((f, i) =>
        f.stream ? (
          <Stream key={i} f={f} biome={t.biome} />
        ) : (
          <mesh key={i} geometry={fordGeo} material={f.mud ? mudWaterMat : waterMat} position={[f.position[0], f.level, f.position[1]]} scale={f.radius} />
        ),
      )}
      <WaterSplash />
      <TiledInstances items={pines} geo={trunkGeo} mat={trunkMat} />
      <TiledInstances items={pines} geo={pineGeo} mat={pineMat} />
      <TiledInstances items={cacti} geo={cactusGeo} mat={cactusMat} />
      <TiledInstances items={rocks} geo={rockGeo} mat={rockMat} y={0.6} />
      <TiledInstances items={snowy} geo={rockGeo} mat={snowRockMat} y={0.6} scale={1.3} />
      {/* Fondo: llanura lejana para que no se vea el vacío más allá de la cordillera. */}
      <mesh position={[ARENA.center[0], 58, ARENA.center[1]]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[ARENA_HALF * 1.35, ARENA_HALF * 6, 48]} />
        <meshStandardMaterial color={HORIZON[t.biome]} roughness={1} />
      </mesh>
    </>
  );
}

/** Margen (m) alrededor de la pista con suelo físico; más allá solo se ve (nadie llega tan lejos). */
const PHYS_MARGIN = 160;

export function ArenaPhysics({ trackId }: { trackId: ArenaTrackId }) {
  setArenaTrack(trackId);
  // Suelo con física solo en la zona de la pista activa (con margen): se calcula y se monta mucho menos.
  const hf = useMemo(() => arenaHeightfield(regionOf(arenaTracks()[trackId], PHYS_MARGIN)), [trackId]);
  // Solo los troncos y rocas junto a la pista activa (los lejanos nunca se tocan).
  const obstacles = useMemo(() => {
    const r = regionOf(arenaTracks()[trackId], 120);
    return plants(regionOf(arenaTracks()[trackId], 330)).filter((p) => (p.kind !== "cactus" || p.s > 0.9) && inRegion(r, p.x, p.z));
  }, [trackId]);
  // Avisar cuando el suelo ya tiene física (tras montarse los colliders).
  useEffect(() => {
    let raf = 0;
    let frames = 0;
    const tick = () => {
      if (++frames >= 3) arenaStatus.physicsFor = trackId;
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      arenaStatus.physicsFor = null;
    };
  }, [trackId]);
  const { rect } = hf;
  const W = (rect.x1 - rect.x0) / 2;
  const D = (rect.z1 - rect.z0) / 2;
  return (
    <>
      <RigidBody type="fixed" colliders={false} name="ground" position={[(rect.x0 + rect.x1) / 2, 0, (rect.z0 + rect.z1) / 2]}>
        <HeightfieldCollider args={[hf.nRows, hf.nCols, hf.heights as unknown as number[], { x: W * 2, y: 1, z: D * 2 }]} friction={1} />
        {/* Muros invisibles en el borde de la zona con física (muy lejos del camino). */}
        {[
          [0, -D, W, 2],
          [0, D, W, 2],
          [-W, 0, 2, D],
          [W, 0, 2, D],
        ].map(([x, z, hx, hz], i) => (
          <CuboidCollider key={i} args={[hx!, 150, hz!]} position={[x!, 50, z!]} />
        ))}
      </RigidBody>
      <ArenaHazards trackId={trackId} />
      <RigidBody type="fixed" colliders={false} name="trees">
        {obstacles.map((p, i) => (
          <CylinderCollider key={i} args={[2.5, p.kind === "pino" ? 0.4 * p.s : p.kind === "cactus" ? 0.5 * p.s : 1.6 * p.s]} position={[p.x, p.y + 2.5, p.z]} />
        ))}
      </RigidBody>
    </>
  );
}
