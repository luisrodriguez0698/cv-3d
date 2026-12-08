"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, CylinderCollider, RigidBody, type RapierRigidBody } from "@react-three/rapier";
import { BufferAttribute, CanvasTexture, CircleGeometry, Color, DodecahedronGeometry, MeshStandardMaterial, PlaneGeometry, Quaternion, RepeatWrapping, SRGBColorSpace, Vector3 } from "three";
import { PENDULUM_ARM, PENDULUM_PIVOT, arenaHazards, arenaHeight, arenaTracks, pendulumAngle, type ArenaTrackId, type Biome, type HazardPose } from "@/lib/arena";
import { carState } from "@/lib/carState";
import { raceClock, useRace } from "@/lib/race";
import { gameAudio } from "@/lib/audio";
import { useGame } from "@/store/useGame";

/**
 * Trampas del mundo de carreras (ver lib/arena → arenaHazards):
 *  - Péndulos que cruzan el camino: te golpean y te mandan de lado (golpe "blando": empuja, no destroza).
 *  - Charcos (lodo / arena suelta / nieve): frenan y quitan agarre (los aplica Car con arenaMudAt).
 *  - Turbos en el piso: te lanzan hacia delante.
 *  - Rocas en chicana: hay que esquivarlas.
 * Va dentro de <Physics> (tiene colisionadores).
 */

const MUD_COLOR: Record<Biome, string> = { bosque: "#5b3b20", canon: "#f0c27e", montana: "#f4f7fb" };
const ROCK_COLOR: Record<Biome, string> = { bosque: "#7d7a72", canon: "#a4553a", montana: "#8d8a93" };
const POST_COLOR = "#3a2f2a";
const HEAD_COLOR: Record<Biome, string> = { bosque: "#6b4a2f", canon: "#c0392b", montana: "#2f3a56" };

/** Turbo: cuánto acelera (m/s) y tope de velocidad tras el empujón. */
const BOOST_DV = 11;
const BOOST_MAX = 44;
const BOOST_COOLDOWN = 1.2;

/** Tiempo compartido para mover los péndulos: el reloj de la carrera (igual para todos). */
function hazardTime() {
  const st = useRace.getState().stage;
  return st === "running" || st === "countdown" ? raceClock.time : performance.now() / 1000;
}

/** Disco irregular pegado al terreno (para los charcos). */
function puddleGeometry(p: HazardPose & { r: number }) {
  const g = new CircleGeometry(p.r, 28, 0, Math.PI * 2).rotateX(-Math.PI / 2);
  const pos = g.getAttribute("position") as BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const lz = pos.getZ(i);
    const a = Math.atan2(lz, lx);
    const k = i === 0 ? 1 : 0.86 + 0.14 * Math.sin(a * 3 + p.x) * Math.cos(a * 5 + p.z);
    const x = lx * k;
    const z = lz * k;
    pos.setX(i, x);
    pos.setZ(i, z);
    pos.setY(i, Math.max(arenaHeight(p.x + x, p.z + z), p.y - 0.05) + 0.09);
  }
  g.computeVertexNormals();
  return g;
}

/** Textura de flechas del turbo. */
function boostTexture() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#0b3b4f";
  ctx.fillRect(0, 0, 64, 128);
  ctx.strokeStyle = "#5ff3ff";
  ctx.lineWidth = 12;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const y of [30, 94]) {
    ctx.beginPath();
    ctx.moveTo(10, y + 18);
    ctx.lineTo(32, y - 6);
    ctx.lineTo(54, y + 18);
    ctx.stroke();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(1, 2);
  return t;
}

const rockGeo = new DodecahedronGeometry(1.7, 0);
const _q = new Quaternion();
const _qz = new Quaternion();
const _v = new Vector3();
const _Z = new Vector3(0, 0, 1);
const _Y = new Vector3(0, 1, 0);

function Pendulum({ p, biome }: { p: HazardPose & { phase: number }; biome: Biome }) {
  const body = useRef<RapierRigidBody>(null);
  const yawQ = useMemo(() => new Quaternion().setFromAxisAngle(_Y, p.yaw), [p.yaw]);
  const pivot = useMemo(() => new Vector3(p.x, p.y + PENDULUM_PIVOT, p.z), [p]);
  const mats = useMemo(() => ({ post: new MeshStandardMaterial({ color: POST_COLOR, roughness: 0.8 }), head: new MeshStandardMaterial({ color: HEAD_COLOR[biome], roughness: 0.6, flatShading: true }), stripe: new MeshStandardMaterial({ color: "#ffd23f", roughness: 0.6 }) }), [biome]);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  useFrame(() => {
    const b = body.current;
    if (!b) return;
    const th = pendulumAngle(hazardTime(), p.phase);
    // En su marco local (x = a la derecha del camino, z = hacia delante) gira alrededor de z.
    _qz.setFromAxisAngle(_Z, th);
    _q.copy(yawQ).multiply(_qz);
    _v.set(Math.sin(th) * PENDULUM_ARM, -Math.cos(th) * PENDULUM_ARM, 0).applyQuaternion(yawQ).add(pivot);
    b.setNextKinematicTranslation(_v);
    b.setNextKinematicRotation(_q);
  });
  const W = 10.5;
  return (
    <>
      {/* Marco: dos postes a los lados y la viga del eje. */}
      <RigidBody type="fixed" colliders={false} position={[p.x, p.y, p.z]} rotation={[0, p.yaw, 0]}>
        {[-W, W].map((x) => (
          <group key={x}>
            <CuboidCollider args={[0.4, PENDULUM_PIVOT / 2 + 0.6, 0.4]} position={[x, PENDULUM_PIVOT / 2, 0]} />
            <mesh position={[x, PENDULUM_PIVOT / 2 + 0.3, 0]} material={mats.post} castShadow>
              <boxGeometry args={[0.7, PENDULUM_PIVOT + 1.2, 0.7]} />
            </mesh>
          </group>
        ))}
        <mesh position={[0, PENDULUM_PIVOT + 0.5, 0]} material={mats.post} castShadow>
          <boxGeometry args={[W * 2 + 0.7, 0.6, 0.7]} />
        </mesh>
        <mesh position={[0, PENDULUM_PIVOT + 0.5, 0.36]} material={mats.stripe}>
          <boxGeometry args={[W * 2, 0.22, 0.02]} />
        </mesh>
      </RigidBody>
      {/* Mazo: cinemático (empuja de verdad) y golpe "blando" (no destroza el coche de un toque). */}
      <RigidBody
        ref={body}
        type="kinematicPosition"
        colliders={false}
        position={[p.x, p.y + PENDULUM_PIVOT - PENDULUM_ARM, p.z]}
        name="pendulum"
        onCollisionEnter={(e) => {
          if (e.other.rigidBodyObject?.name !== "car") return;
          carState.softHitUntil = performance.now() + 400;
          carState.shake = Math.max(carState.shake, 0.8);
        }}
      >
        <CuboidCollider args={[1.15, 1.15, 1.5]} />
        {/* Tronco/mazo a lo largo del camino. */}
        <mesh material={mats.head} rotation-x={Math.PI / 2} castShadow>
          <cylinderGeometry args={[1.2, 1.2, 3, 10]} />
        </mesh>
        <mesh material={mats.stripe}>
          <torusGeometry args={[1.22, 0.12, 6, 16]} />
        </mesh>
        <mesh position={[0, PENDULUM_ARM / 2, 0]} material={mats.post}>
          <boxGeometry args={[0.22, PENDULUM_ARM, 0.22]} />
        </mesh>
      </RigidBody>
    </>
  );
}

function Boosts({ list }: { list: HazardPose[] }) {
  const tex = useMemo(() => boostTexture(), []);
  const mat = useMemo(() => new MeshStandardMaterial({ map: tex, emissive: new Color("#5ff3ff"), emissiveMap: tex, emissiveIntensity: 1.1, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 }), [tex]);
  const geo = useMemo(() => new PlaneGeometry(4.6, 7.5).rotateX(-Math.PI / 2), []);
  useEffect(
    () => () => {
      tex.dispose();
      mat.dispose();
      geo.dispose();
    },
    [tex, mat, geo],
  );
  const last = useRef(-1e9);
  useFrame((_, dt) => {
    // Flechas que corren hacia delante.
    tex.offset.y -= dt * 1.6;
    const now = performance.now();
    if (now - last.current < BOOST_COOLDOWN * 1000 || !carState.grounded || carState.destroyed || carState.frozen) return;
    const c = carState.position;
    for (const b of list) {
      const dx = c.x - b.x;
      const dz = c.z - b.z;
      const fx = Math.sin(b.yaw);
      const fz = Math.cos(b.yaw);
      const along = dx * fx + dz * fz;
      const side = dx * fz - dz * fx;
      if (Math.abs(along) > 4 || Math.abs(side) > 2.6) continue;
      // Empuja en el sentido en que vas (si vas en reversa por la pista, también).
      const v = carState.velocity;
      const dir = v.x * fx + v.z * fz >= 0 ? 1 : -1;
      const speed = Math.hypot(v.x, v.z);
      const dv = Math.max(0, Math.min(BOOST_DV, BOOST_MAX - speed));
      if (dv <= 0.5) continue;
      carState.hitPush = { dvx: carState.hitPush.dvx + fx * dir * dv, dvz: carState.hitPush.dvz + fz * dir * dv, dw: carState.hitPush.dw };
      carState.shake = Math.max(carState.shake, 0.35);
      gameAudio.chime(2);
      useGame.getState().showNotice("⚡ ¡Turbo!", 900);
      last.current = now;
      break;
    }
  });
  return (
    <>
      {list.map((b, i) => (
        <mesh key={i} geometry={geo} material={mat} position={[b.x, Math.max(arenaHeight(b.x, b.z), b.y - 0.05) + 0.1, b.z]} rotation-y={b.yaw} receiveShadow />
      ))}
    </>
  );
}

export default function ArenaHazards({ trackId }: { trackId: ArenaTrackId }) {
  const biome = arenaTracks()[trackId].biome;
  const hz = useMemo(() => arenaHazards(trackId), [trackId]);
  const puddles = useMemo(() => hz.mud.map(puddleGeometry), [hz]);
  const mudMat = useMemo(() => new MeshStandardMaterial({ color: MUD_COLOR[biome], roughness: biome === "montana" ? 0.5 : 0.95, polygonOffset: true, polygonOffsetFactor: -1 }), [biome]);
  const rockMat = useMemo(() => new MeshStandardMaterial({ color: ROCK_COLOR[biome], roughness: 1, flatShading: true }), [biome]);
  useEffect(
    () => () => {
      puddles.forEach((g) => g.dispose());
      mudMat.dispose();
      rockMat.dispose();
    },
    [puddles, mudMat, rockMat],
  );
  return (
    <>
      {hz.pendulums.map((p, i) => (
        <Pendulum key={i} p={p} biome={biome} />
      ))}
      {puddles.map((g, i) => (
        <mesh key={i} geometry={g} material={mudMat} position={[hz.mud[i]!.x, 0, hz.mud[i]!.z]} receiveShadow />
      ))}
      <Boosts list={hz.boosts} />
      <RigidBody type="fixed" colliders={false} name="rocks">
        {hz.rocks.map((r, i) => (
          <group key={i}>
            <CylinderCollider args={[1.4 * r.s, 1.45 * r.s]} position={[r.x, r.y + 1.2 * r.s, r.z]} />
            <mesh geometry={rockGeo} material={rockMat} position={[r.x, r.y + 0.9 * r.s, r.z]} rotation={[0.3, i * 1.3, 0.2]} scale={r.s} castShadow receiveShadow />
          </group>
        ))}
      </RigidBody>
    </>
  );
}
