"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { envState } from "@/lib/environment";
import { CapsuleCollider, CuboidCollider, CylinderCollider, InstancedRigidBodies, RigidBody, useRapier, type CollisionEnterPayload, type InstancedRigidBodyProps, type RapierRigidBody } from "@react-three/rapier";
import { AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, CylinderGeometry, DodecahedronGeometry, DoubleSide, InstancedMesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, Quaternion, RepeatWrapping, SRGBColorSpace, Vector3 } from "three";
import { useThree } from "@react-three/fiber";
import { ARENA, BRIDGE, MEGA, PENDULUM_ARM, PENDULUM_PIVOT, TUNNEL as TUN, TUNNEL_INNER, WHOOPS, arenaHazards, arenaHeight, arenaTracks, iceMode, pendulumAngle, type ArenaTrack, type ArenaTrackId, type Biome, type HazardPose, type TunnelKind } from "@/lib/arena";
import { tunnelState } from "@/lib/fxState";
import { explode } from "@/components/world/fx/explode";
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
 *  - Mega rampas (pista naranja de juguete): turbo → rampa → foso → aterrizaje. Si caes al foso,
 *    vuelves al último checkpoint.
 *  - Túneles con paredes y luces, lomitas que hacen saltar y zonas de reparación automática.
 * Va dentro de <Physics> (tiene colisionadores).
 */

const MUD_COLOR: Record<Biome, string> = { bosque: "#5b3b20", canon: "#f0c27e", montana: "#f4f7fb", glaciar: "#f7fbff" };
const ROCK_COLOR: Record<Biome, string> = { bosque: "#7d7a72", canon: "#a4553a", montana: "#8d8a93", glaciar: "#9fc3dc" };
const POST_COLOR = "#3a2f2a";
const HEAD_COLOR: Record<Biome, string> = { bosque: "#6b4a2f", canon: "#c0392b", montana: "#2f3a56", glaciar: "#2a6f9a" };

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

// ── Mega rampa ──────────────────────────────────────────────────

const TOY_ORANGE = "#ff7a1a";
const TOY_BLUE = "#1e6bff";
const PIT: Record<Biome, { color: string; glow: string; label: string }> = {
  bosque: { color: "#16324a", glow: "#3fd0ff", label: "💦 ¡Al agua!" },
  canon: { color: "#7a1606", glow: "#ff5a1f", label: "🌋 ¡A la lava!" },
  montana: { color: "#0e2340", glow: "#9fe8ff", label: "🧊 ¡Al hielo!" },
  glaciar: { color: "#0b2a44", glow: "#7ff0ff", label: "🥶 ¡Al agua helada!" },
};
/** Media del grosor de las rampas (m): macizas, para que no se vean como una tabla. */
const RAMP_T = 1.2;

/** Textura del foso: manchas que brillan (lava / agua / hielo según el mundo). */
function pitTexture(base: string, glow: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = base;
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 40; i++) {
    const x = (i * 53) % 128;
    const y = (i * 97) % 128;
    const r = 6 + ((i * 31) % 14);
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, glow);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(3, 2);
  return t;
}

/** Rectángulo pegado al terreno (marco local de la rampa: x a la derecha, z hacia delante). */
function drapedRect(m: HazardPose, w: number, z0: number, z1: number, lift: number) {
  const g = new PlaneGeometry(w, z1 - z0, 12, 10).rotateX(-Math.PI / 2);
  const pos = g.getAttribute("position") as BufferAttribute;
  const s = Math.sin(m.yaw);
  const c = Math.cos(m.yaw);
  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const lz = pos.getZ(i) + (z0 + z1) / 2;
    // Local → mundo: adelante = (sin, cos), derecha = (cos, −sin).
    const wx = m.x + s * lz + c * lx;
    const wz = m.z + c * lz - s * lx;
    pos.setZ(i, lz);
    pos.setY(i, arenaHeight(wx, wz) + lift);
  }
  g.computeVertexNormals();
  return g;
}

function MegaJump({ m, biome }: { m: HazardPose & { yEnd: number }; biome: Biome }) {
  const { rampLen, gap, landLen, width, pitWidth } = MEGA;
  // Un poco hundida: el borde de entrada queda al ras del suelo aunque el terreno no sea exacto.
  const y0 = m.y - 0.15;
  // Si el suelo sube hacia el aterrizaje, la rampa de subida crece y la de bajada se achata: así el
  // borde del aterrizaje siempre queda por debajo del de despegue (no se choca de frente con él).
  const rampH = Math.max(MEGA.rampH, m.yEnd - y0 + 1.6);
  const landH = Math.max(0.8, Math.min(MEGA.landH, y0 + rampH - 0.4 - m.yEnd));
  const a = Math.atan2(rampH, rampLen);
  const b = Math.atan2(landH, landLen);
  const z1 = rampLen + gap;
  const slopeA = Math.hypot(rampLen, rampH);
  const slopeB = Math.hypot(landLen, landH);
  const yTop = m.yEnd + landH;
  const pit = PIT[biome];
  const res = useMemo(() => {
    const tex = pitTexture(pit.color, pit.glow);
    return {
      tex,
      pitGeo: drapedRect(m, pitWidth, rampLen - 0.5, z1 + 0.5, 0.3),
      pitMat: new MeshStandardMaterial({ map: tex, emissive: new Color(pit.glow), emissiveMap: tex, emissiveIntensity: 0.9, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2 }),
      orange: new MeshStandardMaterial({ color: TOY_ORANGE, roughness: 0.35, metalness: 0.05 }),
      blue: new MeshStandardMaterial({ color: TOY_BLUE, roughness: 0.4 }),
      white: new MeshStandardMaterial({ color: "#ffffff", emissive: new Color("#ffffff"), emissiveIntensity: 0.4 }),
    };
  }, [m, pit, pitWidth, rampLen, z1]);
  useEffect(
    () => () => {
      res.tex.dispose();
      res.pitGeo.dispose();
      for (const k of ["pitMat", "orange", "blue", "white"] as const) res[k].dispose();
    },
    [res],
  );
  // Rampa de subida: su cara de arriba va de (z=0, y0) a (z=rampLen, y0+rampH).
  const kick: [number, number, number] = [0, y0 + rampH / 2 - RAMP_T * Math.cos(a), rampLen / 2 + RAMP_T * Math.sin(a)];
  // Rampa de bajada: de (z1, yTop) a (z1+landLen, yEnd).
  const land: [number, number, number] = [0, yTop - landH / 2 - RAMP_T * Math.cos(b), z1 + landLen / 2 - RAMP_T * Math.sin(b)];
  const rails = (len: number) =>
    [-1, 1].map((sd) => (
      <mesh key={sd} position={[sd * (width / 2 + 0.2), RAMP_T + 0.25, 0]} material={res.blue} castShadow>
        <boxGeometry args={[0.4, 0.5, len]} />
      </mesh>
    ));
  const pillars = (zs: number[], topAt: (z: number) => number) =>
    zs.map((z) =>
      [-1, 1].map((sd) => {
        const top = topAt(z);
        const h = Math.max(0.5, top - (y0 - 4));
        return (
          <mesh key={`${z}${sd}`} position={[sd * (width / 2 - 0.8), top - h / 2, z]} material={res.blue}>
            <cylinderGeometry args={[0.35, 0.35, h, 8]} />
          </mesh>
        );
      }),
    );
  return (
    <>
      <RigidBody type="fixed" colliders={false} position={[m.x, 0, m.z]} rotation={[0, m.yaw, 0]} name="mega">
        <group position={kick} rotation={[-a, 0, 0]}>
          <CuboidCollider args={[width / 2, RAMP_T, slopeA / 2]} friction={1.2} />
          <mesh material={res.orange} castShadow receiveShadow>
            <boxGeometry args={[width, RAMP_T * 2, slopeA]} />
          </mesh>
          <mesh position={[0, RAMP_T + 0.01, 0]} rotation-x={-Math.PI / 2} material={res.white}>
            <planeGeometry args={[0.35, slopeA * 0.9]} />
          </mesh>
          {rails(slopeA)}
        </group>
        <group position={land} rotation={[b, 0, 0]}>
          <CuboidCollider args={[width / 2, RAMP_T, slopeB / 2]} friction={1.2} />
          <mesh material={res.orange} castShadow receiveShadow>
            <boxGeometry args={[width, RAMP_T * 2, slopeB]} />
          </mesh>
          <mesh position={[0, RAMP_T + 0.01, 0]} rotation-x={-Math.PI / 2} material={res.white}>
            <planeGeometry args={[0.35, slopeB * 0.9]} />
          </mesh>
          {rails(slopeB)}
        </group>
        {pillars([rampLen * 0.55, rampLen - 0.8], (z) => y0 + (rampH * z) / rampLen - 0.3)}
        {pillars([z1 + 0.8, z1 + landLen * 0.45], (z) => yTop - (landH * (z - z1)) / landLen - 0.3)}
      </RigidBody>
      <mesh geometry={res.pitGeo} material={res.pitMat} position={[m.x, 0, m.z]} rotation-y={m.yaw} />
    </>
  );
}

/** Caer al foso de una mega rampa: de vuelta al último checkpoint (protegido unos segundos). */
function PitWatch({ megas, biome }: { megas: (HazardPose & { yEnd: number })[]; biome: Biome }) {
  const last = useRef(-1e9);
  /** Desde cuándo está atorado (colgando del borde de la rampa sobre el foso, casi parado). */
  const stuckSince = useRef(0);
  useFrame(() => {
    const now = performance.now();
    if (now - last.current < 1500 || carState.frozen || carState.destroyed) return;
    let stuck = false;
    const c = carState.position;
    for (const m of megas) {
      const dx = c.x - m.x;
      const dz = c.z - m.z;
      const along = dx * Math.sin(m.yaw) + dz * Math.cos(m.yaw);
      const side = dx * Math.cos(m.yaw) - dz * Math.sin(m.yaw);
      if (along < MEGA.rampLen - 3 || along > MEGA.rampLen + MEGA.gap || Math.abs(side) > MEGA.pitWidth / 2) continue;
      const slow = Math.hypot(carState.velocity.x, carState.velocity.z) < 1.5;
      if (slow) stuck = true;
      const fell = along > MEGA.rampLen + 0.5 && c.y < arenaHeight(c.x, c.z) + 1.4;
      const hanging = slow && now - stuckSince.current > 2000 && stuckSince.current > 0;
      if (!fell && !hanging) continue; // aún volando (o subiendo la rampa)
      last.current = now;
      stuckSince.current = 0;
      const rp = carState.respawnPoint;
      const back = MEGA.boostBefore + 25;
      carState.placeRequest = rp ? { ...rp } : { position: [m.x - Math.sin(m.yaw) * back, m.y + 1.6, m.z - Math.cos(m.yaw) * back], yaw: m.yaw };
      carState.shake = Math.max(carState.shake, 0.7);
      gameAudio.impact(0.6);
      useGame.getState().showNotice(`${PIT[biome].label} De vuelta al último checkpoint`, 1800);
      return;
    }
    if (!stuck) stuckSince.current = 0;
    else if (!stuckSince.current) stuckSince.current = now;
  });
  return null;
}

// ── Túnel oscuro ────────────────────────────────────────────────
//
// Largo y sin luces: dentro solo alumbran los faros (TunnelDarkness apaga el ambiente). Encima va
// tierra (un cerro, o el suelo de arriba en los subterráneos) que lib/arena ya talla a ras del techo.

const TUNNEL_COLORS: Record<Biome, { wall: string; cover: string; portal: string }> = {
  bosque: { wall: "#6f6a60", cover: "#5a9f47", portal: "#5d554b" },
  canon: { wall: "#a4553a", cover: "#d99d5f", portal: "#8a4329" },
  montana: { wall: "#8f96a0", cover: "#8d8a93", portal: "#6e737c" },
  glaciar: { wall: "#9cc0da", cover: "#eef5fb", portal: "#7fa8c8" },
};

function Tunnel({ t, biome }: { t: { kind: TunnelKind; cover: number; segs: (HazardPose & { len: number })[] }; biome: Biome }) {
  const mats = useMemo(() => {
    const c = TUNNEL_COLORS[biome];
    const wall = new MeshStandardMaterial({ color: c.wall, roughness: 0.95, flatShading: true });
    const ceiling = new MeshStandardMaterial({ color: "#2a2828", roughness: 1 });
    const cover = new MeshStandardMaterial({ color: c.cover, roughness: 0.95, flatShading: true });
    return {
      wall,
      ceiling,
      cover,
      // Techo: arriba la tierra, abajo la bóveda oscura, a los lados la pared.
      roof: [wall, wall, cover, ceiling, wall, wall],
      portal: new MeshStandardMaterial({ color: c.portal, roughness: 0.9, flatShading: true }),
      stripe: new MeshStandardMaterial({ color: "#ffd23f", roughness: 0.6 }),
      dark: new MeshStandardMaterial({ color: "#1d1b24", roughness: 0.6 }),
      // Reflectantes: sin brillo propio; con los faros encima destacan (guían en la oscuridad).
      reflector: new MeshStandardMaterial({ color: "#ffffff", roughness: 0.15, metalness: 0.2 }),
      amber: new MeshStandardMaterial({ color: "#ffb21a", roughness: 0.2, metalness: 0.1 }),
      // "Luz al final del túnel": la boca brilla vista desde dentro (sin niebla, suma luz).
      glow: new MeshBasicMaterial({ color: "#fff6e0", transparent: true, opacity: 0, depthWrite: false, fog: false, blending: AdditiveBlending, side: DoubleSide }),
    };
  }, [biome]);
  useFrame(() => {
    // Solo se ve con los ojos acostumbrados a la oscuridad; de noche afuera tampoco hay luz.
    // Siempre visible (con opacidad 0 no se nota): así su shader se compila al cargar y no al entrar.
    mats.glow.opacity = tunnelState.dark * 0.85 * (1 - envState.night * 0.85);
  });
  useEffect(
    () => () => {
      for (const [k, m] of Object.entries(mats)) if (k !== "roof") (m as MeshStandardMaterial).dispose();
    },
    [mats],
  );
  const W = TUN.half;
  const H = TUN.height;
  // Paredes gruesas: de la cara interior hacia fuera (la tierra sube escondida dentro).
  const WT = TUN.wall;
  const WC = TUNNEL_INNER + WT / 2;
  const OUT = TUNNEL_INNER + WT;
  const top = t.cover + 0.3;
  const segs = t.segs;
  const ends = [
    { sg: segs[0]!, dir: -1 },
    { sg: segs[segs.length - 1]!, dir: 1 },
  ];
  return (
    <RigidBody type="fixed" colliders={false} name="tunnel">
      {segs.map((sg, i) => (
        <group key={i} position={[sg.x, sg.y, sg.z]} rotation={[0, sg.yaw, 0]}>
          {[-1, 1].map((sd) => (
            <group key={sd}>
              <CuboidCollider args={[WT / 2, top / 2, sg.len / 2]} position={[sd * WC, top / 2, 0]} />
              <mesh position={[sd * WC, top / 2, 0]} material={mats.wall} receiveShadow>
                <boxGeometry args={[WT, top, sg.len]} />
              </mesh>
              {/* Ojos de gato cada tramo: uno blanco y, cada tres, uno ámbar. */}
              <mesh position={[sd * (W - 0.62), 0.9, 0]} material={i % 3 ? mats.reflector : mats.amber}>
                <boxGeometry args={[0.08, 0.22, 0.7]} />
              </mesh>
            </group>
          ))}
          <CuboidCollider args={[OUT, (top - H) / 2, sg.len / 2]} position={[0, H + (top - H) / 2, 0]} />
          <mesh position={[0, H + (top - H) / 2, 0]} material={mats.roof} receiveShadow castShadow>
            <boxGeometry args={[OUT * 2, top - H, sg.len]} />
          </mesh>
        </group>
      ))}
      {/* Bocas: fachada con franjas de peligro alrededor de la entrada. */}
      {ends.map(({ sg, dir }, k) => {
        const off = (dir * sg.len) / 2;
        const fw = OUT * 2 + 1;
        return (
          <group key={`p${k}`} position={[sg.x + Math.sin(sg.yaw) * off, sg.y, sg.z + Math.cos(sg.yaw) * off]} rotation={[0, sg.yaw, 0]}>
            {[-1, 1].map((sd) => (
              <group key={sd}>
                <CuboidCollider args={[(OUT + 0.5 - W) / 2, (top + 1.5) / 2, 1]} position={[sd * (W + OUT + 0.5) / 2, (top + 1.5) / 2 - 0.5, 0]} />
                <mesh position={[sd * (W + OUT + 0.5) / 2, (top + 1.5) / 2 - 0.5, 0]} material={mats.portal} castShadow>
                  <boxGeometry args={[OUT + 0.5 - W, top + 1.5, 2]} />
                </mesh>
              </group>
            ))}
            <mesh position={[0, H + (top + 1.5 - H) / 2, 0]} material={mats.portal} castShadow>
              <boxGeometry args={[fw, top + 1.5 - H, 2]} />
            </mesh>
            {/* Brillo de la boca, un poco hacia dentro. */}
            <mesh position={[0, H / 2, -dir * 0.6]} material={mats.glow}>
              <planeGeometry args={[W * 2, H]} />
            </mesh>
            {/* Franjas amarillas y negras sobre la entrada. */}
            {Array.from({ length: 8 }, (_, j) => (
              <mesh key={j} position={[(j - 3.5) * (W / 4), H + 0.45, dir * 1.02]} material={j % 2 ? mats.dark : mats.stripe}>
                <boxGeometry args={[W / 4, 0.9, 0.04]} />
              </mesh>
            ))}
          </group>
        );
      })}
    </RigidBody>
  );
}

/**
 * Oscuridad dentro de los túneles: según cuánto se ha entrado (desde la boca más cercana), apaga el
 * sol, el cielo y el reflejo del entorno, y la niebla se vuelve negra. Si el coche lleva las luces
 * apagadas, se encienden solas (y se vuelven a apagar al salir).
 */
function TunnelDarkness({ tunnels }: { tunnels: { segs: (HazardPose & { len: number })[] }[] }) {
  const camera = useThree((s) => s.camera);
  const autoLights = useRef(false);
  useEffect(
    () => () => {
      tunnelState.dark = 0;
    },
    [],
  );
  useFrame((_, delta) => {
    const p = camera.position;
    let depth = -1;
    for (const t of tunnels) {
      const segs = t.segs;
      for (let k = 0; k < segs.length; k++) {
        const sg = segs[k]!;
        const dx = p.x - sg.x;
        const dz = p.z - sg.z;
        // Coordenadas locales del tramo: a lo largo y de lado.
        const along = dx * Math.sin(sg.yaw) + dz * Math.cos(sg.yaw);
        const side = dx * Math.cos(sg.yaw) - dz * Math.sin(sg.yaw);
        if (Math.abs(along) > sg.len / 2 + 0.01 || Math.abs(side) > TUN.half || p.y < sg.y - 2 || p.y > sg.y + TUN.height) continue;
        const fromIn = k * 5 + (along + sg.len / 2);
        const fromOut = (segs.length - 1 - k) * 5 + (sg.len / 2 - along);
        depth = Math.max(depth, Math.min(fromIn, fromOut));
      }
    }
    const target = depth < 0 ? 0 : Math.min(1, Math.max(0, (depth - 2) / 20));
    // Los ojos se acostumbran rápido al entrar y un poco más lento al salir.
    const rate = target > tunnelState.dark ? 3 : 2;
    tunnelState.dark += (target - tunnelState.dark) * Math.min(1, delta * rate);
    if (tunnelState.dark < 0.002) tunnelState.dark = 0;
    // Faros automáticos.
    const g = useGame.getState();
    if (depth >= 0 && !g.lightsOn && !autoLights.current) {
      autoLights.current = true;
      g.setLights(true);
      g.showNotice("🔦 Túnel oscuro: luces encendidas", 1800);
    } else if (depth < 0 && autoLights.current && tunnelState.dark < 0.05) {
      autoLights.current = false;
      if (g.lightsOn) g.setLights(false);
    }
  });
  return null;
}

// ── Muros de cubos en la entrada de los túneles ────────────────

const CUBE = 1.35;
const cubeGeo = new BoxGeometry(CUBE * 0.97, CUBE * 0.97, CUBE * 0.97);
const cubeMat = new MeshStandardMaterial({ roughness: 0.75, flatShading: true });
const CUBE_COLORS = ["#ff7a1a", "#1e6bff", "#ffd23f", "#ff4d6d", "#2ecc71"].map((c) => new Color(c));

/** Muros de cubos livianos: se atraviesan rompiéndolos sin dañar el coche. Se rearman en cada carrera. */
function BreakWalls({ list }: { list: HazardPose[] }) {
  const ref = useRef<InstancedMesh>(null);
  const goAt = useRace((s) => s.goAt);
  const instances = useMemo(() => {
    const out: InstancedRigidBodyProps[] = [];
    const cols = Math.floor(((TUN.half - 0.7) * 2) / CUBE);
    list.forEach((w, wi) => {
      const c = Math.cos(w.yaw);
      const s = Math.sin(w.yaw);
      for (let row = 0; row < 3; row++)
        for (let col = 0; col < cols; col++) {
          const lx = (col - (cols - 1) / 2) * CUBE + (row % 2 ? CUBE * 0.25 : -CUBE * 0.25);
          out.push({ key: `${goAt}-${wi}-${row}-${col}`, position: [w.x + c * lx, w.y + CUBE / 2 + row * CUBE + 0.02, w.z - s * lx], rotation: [0, w.yaw, 0] });
        }
    });
    return out;
  }, [list, goAt]);
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    for (let i = 0; i < instances.length; i++) m.setColorAt(i, CUBE_COLORS[(i * 7 + Math.floor(i / 3)) % CUBE_COLORS.length]!);
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [instances]);
  if (!list.length) return null;
  return (
    <InstancedRigidBodies key={goAt} instances={instances} colliders="cuboid" mass={0.35} friction={0.7} linearDamping={0.15} angularDamping={0.3}>
      <instancedMesh ref={ref} args={[cubeGeo, cubeMat, instances.length]} castShadow receiveShadow frustumCulled={false} />
    </InstancedRigidBodies>
  );
}

// ── Barriles bomba ──────────────────────────────────────────────

const barrelGeo = new CylinderGeometry(0.42, 0.42, 1.05, 14);
const barrelRingGeo = new CylinderGeometry(0.44, 0.44, 0.1, 14);
const barrelMat = new MeshStandardMaterial({ color: "#e0242f", roughness: 0.4, metalness: 0.35 });
const barrelRingMat = new MeshStandardMaterial({ color: "#ffd23f", emissive: "#ffb020", emissiveIntensity: 0.6, roughness: 0.5 });

/** Barriles que estallan al golpearlos fuerte (y en cadena). Cada jugador ve los suyos; se reponen en cada carrera. */
function ArenaBarrels({ list }: { list: HazardPose[] }) {
  const goAt = useRace((s) => s.goAt);
  return <BarrelSet key={goAt} list={list} />;
}

function BarrelSet({ list }: { list: HazardPose[] }) {
  const { world } = useRapier();
  const bodies = useRef<(RapierRigidBody | null)[]>([]);
  const gone = useRef(new Set<number>());
  const meshes = useRef<(import("three").Group | null)[]>([]);
  const detonate = (i: number, delayMs = 0) => {
    const fire = () => {
      const b = bodies.current[i];
      if (!b || gone.current.has(i)) return;
      gone.current.add(i);
      const p = b.translation();
      explode(world, p, { radius: 9, force: 14, carDamage: 22, ignoreHandle: b.handle });
      // Se esconde y deja de chocar (no se desmonta: así no cambia nada más en la escena).
      b.setEnabled(false);
      const g = meshes.current[i];
      if (g) g.visible = false;
      bodies.current.forEach((other, j) => {
        if (!other || j === i || gone.current.has(j)) return;
        const q = other.translation();
        if (Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < 6) detonate(j, 160 + Math.random() * 220);
      });
    };
    if (delayMs > 0) window.setTimeout(fire, delayMs);
    else fire();
  };
  const onHit = (i: number) => (payload: CollisionEnterPayload) => {
    const self = bodies.current[i];
    if (!self) return;
    const a = self.linvel();
    const o = payload.other.rigidBody?.linvel() ?? { x: 0, y: 0, z: 0 };
    if (Math.hypot(a.x - o.x, a.y - o.y, a.z - o.z) > 5) detonate(i, 60);
  };
  return (
    <>
      {list.map((p, i) => (
        <RigidBody key={i} ref={(el) => void (bodies.current[i] = el)} position={[p.x, Math.max(p.y, arenaHeight(p.x, p.z)) + 0.56, p.z]} colliders={false} onCollisionEnter={onHit(i)}>
          <CylinderCollider args={[0.525, 0.42]} mass={10} friction={0.6} />
          <group ref={(el) => void (meshes.current[i] = el)}>
            <mesh geometry={barrelGeo} material={barrelMat} castShadow receiveShadow />
            <mesh geometry={barrelRingGeo} material={barrelRingMat} position={[0, 0.3, 0]} />
            <mesh geometry={barrelRingGeo} material={barrelRingMat} position={[0, -0.3, 0]} />
          </group>
        </RigidBody>
      ))}
    </>
  );
}

// ── Hielo ───────────────────────────────────────────────────────

/** Cinta de hielo sobre el camino, del punto `a` al `b` del trazado (abierta, no cierra la vuelta). */
function iceRibbon(tr: ArenaTrack, a: number, b: number) {
  const n = tr.path.length;
  const half = ARENA.road + 0.6;
  const cols = 5;
  const count = b - a + 1;
  const pos = new Float32Array(count * cols * 3);
  for (let k = 0; k < count; k++) {
    const i = (((a + k) % n) + n) % n;
    const p0 = tr.path[(i - 1 + n) % n]!;
    const p1 = tr.path[(i + 1) % n]!;
    let tx = p1[0] - p0[0];
    let tz = p1[1] - p0[1];
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    for (let c = 0; c < cols; c++) {
      const side = (-1 + (2 * c) / (cols - 1)) * half;
      const x = tr.path[i]![0] + tz * side;
      const z = tr.path[i]![1] - tx * side;
      const j = (k * cols + c) * 3;
      pos[j] = x;
      pos[j + 1] = Math.max(arenaHeight(x, z), tr.pathH[i]! - 0.05) + 0.14; // sobre el asfalto (0.12), bajo las líneas (0.16)
      pos[j + 2] = z;
    }
  }
  const index: number[] = [];
  for (let k = 0; k < count - 1; k++)
    for (let c = 0; c < cols - 1; c++) {
      const p = k * cols + c;
      const q = (k + 1) * cols + c;
      index.push(p, q, p + 1, p + 1, q, q + 1);
    }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Tramos de hielo (o toda la pista en la carrera "pista congelada"): azul brillante y resbaloso (lo aplica Car). */
function IcePatches({ tr }: { tr: ArenaTrack }) {
  const all = useRace((s) => !!s.config.ice && s.stage !== "off");
  const geos = useMemo(() => (all ? [iceRibbon(tr, 0, tr.path.length)] : tr.ice.map((p) => iceRibbon(tr, p.from, p.to))), [tr, all]);
  const mat = useMemo(() => new MeshStandardMaterial({ color: "#d6f1ff", roughness: 0.05, metalness: 0.15, transparent: true, opacity: 0.78, polygonOffset: true, polygonOffsetFactor: -2 }), []);
  useEffect(() => {
    iceMode.all = all;
    return () => {
      iceMode.all = false;
    };
  }, [all]);
  useEffect(
    () => () => {
      geos.forEach((g) => g.dispose());
    },
    [geos],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  return (
    <>
      {geos.map((g, i) => (
        <mesh key={i} geometry={g} material={mat} receiveShadow />
      ))}
    </>
  );
}

// ── Lomitas ─────────────────────────────────────────────────────

function Whoops({ list }: { list: HazardPose[] }) {
  const mat = useMemo(() => new MeshStandardMaterial({ color: "#ffd23f", roughness: 0.6 }), []);
  const dark = useMemo(() => new MeshStandardMaterial({ color: "#2c2a2e", roughness: 0.7 }), []);
  useEffect(
    () => () => {
      mat.dispose();
      dark.dispose();
    },
    [mat, dark],
  );
  const half = ARENA.road + 0.5;
  return (
    <RigidBody type="fixed" colliders={false} name="whoops">
      {list.map((p, i) => {
        const y = Math.max(arenaHeight(p.x, p.z), p.y) - WHOOPS.r + WHOOPS.rise;
        return (
          <group key={i} position={[p.x, y, p.z]} rotation={[0, p.yaw, Math.PI / 2]}>
            <CylinderCollider args={[half, WHOOPS.r]} />
            <mesh material={i % 2 ? dark : mat} castShadow receiveShadow>
              <cylinderGeometry args={[WHOOPS.r, WHOOPS.r, half * 2, 12]} />
            </mesh>
          </group>
        );
      })}
    </RigidBody>
  );
}

// ── Reparación automática ───────────────────────────────────────

function repairTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#0f5c3a";
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = "#7dffb8";
  g.fillRect(52, 24, 24, 80);
  g.fillRect(24, 52, 80, 24);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(3, 1);
  return t;
}

const REPAIR_COOLDOWN = 4;

function RepairZones({ list }: { list: HazardPose[] }) {
  const tex = useMemo(() => repairTexture(), []);
  const mat = useMemo(() => new MeshStandardMaterial({ map: tex, emissive: new Color("#3dff9a"), emissiveMap: tex, emissiveIntensity: 0.8, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 }), [tex]);
  const post = useMemo(() => new MeshStandardMaterial({ color: "#22c38e", emissive: new Color("#22c38e"), emissiveIntensity: 0.5 }), []);
  const geo = useMemo(() => new PlaneGeometry(ARENA.road * 2, 6).rotateX(-Math.PI / 2), []);
  useEffect(
    () => () => {
      tex.dispose();
      mat.dispose();
      post.dispose();
      geo.dispose();
    },
    [tex, mat, post, geo],
  );
  const last = useRef(-1e9);
  useFrame((_, dt) => {
    tex.offset.x += dt * 0.4;
    const now = performance.now();
    if (now - last.current < REPAIR_COOLDOWN * 1000 || carState.destroyed || carState.health >= 99) return;
    const c = carState.position;
    for (const r of list) {
      const dx = c.x - r.x;
      const dz = c.z - r.z;
      const along = dx * Math.sin(r.yaw) + dz * Math.cos(r.yaw);
      const side = dx * Math.cos(r.yaw) - dz * Math.sin(r.yaw);
      if (Math.abs(along) > 3.5 || Math.abs(side) > ARENA.road + 1) continue;
      carState.repairRequest = true;
      useGame.getState().showNotice("🔧 ¡Reparación automática!", 1400);
      last.current = now;
      break;
    }
  });
  const W = ARENA.road + 1.2;
  return (
    <>
      {list.map((r, i) => {
        const y = Math.max(arenaHeight(r.x, r.z), r.y - 0.05);
        return (
          <group key={i} position={[r.x, y, r.z]} rotation-y={r.yaw}>
            <mesh geometry={geo} material={mat} position-y={0.1} receiveShadow />
            {/* Arco verde de "pits" sobre el camino. */}
            {[-W, W].map((x) => (
              <mesh key={x} position={[x, 3, 0]} material={post} castShadow>
                <boxGeometry args={[0.5, 6, 0.5]} />
              </mesh>
            ))}
            <mesh position={[0, 6, 0]} material={post} castShadow>
              <boxGeometry args={[W * 2 + 0.5, 0.6, 0.6]} />
            </mesh>
          </group>
        );
      })}
    </>
  );
}

// ── Puente del cruce (circuitos en 8) ──────────────────────────

/** Tablero naranja tipo pista de juguete con rieles azules y pilares, sobre el camino de abajo. */
/** Índices a cada lado del centro del puente con barandal (tablero + parte alta de las rampas). */
const RAIL_IDX = 15;

function Bridge({ tr }: { tr: ArenaTrack }) {
  const b = tr.bridge!;
  const n = tr.path.length;
  const mats = useMemo(
    () => ({
      deck: new MeshStandardMaterial({ color: TOY_ORANGE, roughness: 0.4 }),
      rail: new MeshStandardMaterial({ color: TOY_BLUE, roughness: 0.4 }),
      pillar: new MeshStandardMaterial({ color: "#e9e4da", roughness: 0.8 }),
    }),
    [],
  );
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  const W = ARENA.road + 0.8;
  const segs = useMemo(() => {
    const out: { x: number; y: number; z: number; yaw: number; pitch: number; len: number; k: number; deck: boolean }[] = [];
    // Barandales también en la parte alta de las rampas (el terraplén cae a los lados).
    for (let k = -RAIL_IDX; k < RAIL_IDX; k++) {
      const i = (((b.over + k) % n) + n) % n;
      const j = (i + 1) % n;
      const [ax, az] = tr.path[i]!;
      const [bx, bz] = tr.path[j]!;
      const len = Math.hypot(bx - ax, bz - az);
      const ha = tr.pathH[i]!;
      const hb = tr.pathH[j]!;
      out.push({ x: (ax + bx) / 2, y: (ha + hb) / 2, z: (az + bz) / 2, yaw: Math.atan2(bx - ax, bz - az), pitch: Math.atan2(hb - ha, len), len: len + 0.4, k, deck: k >= -BRIDGE.deck - 1 && k <= BRIDGE.deck + 1 });
    }
    return out;
  }, [tr, b, n]);
  return (
    <RigidBody type="fixed" colliders={false} name="bridge">
      {segs.map((sg) => (
        <group key={sg.k} position={[sg.x, sg.y, sg.z]} rotation={[0, sg.yaw, 0]}>
          <group rotation={[-sg.pitch, 0, 0]}>
            {/* Tablero: la cara de arriba queda a la altura del camino. */}
            {sg.deck && (
              <>
                <CuboidCollider args={[W, 0.5, sg.len / 2]} position={[0, -0.5, 0]} friction={1.1} />
                <mesh position={[0, -0.6, 0]} material={mats.deck} castShadow receiveShadow>
                  <boxGeometry args={[W * 2, 1.1, sg.len]} />
                </mesh>
              </>
            )}
            {[-1, 1].map((sd) => {
              // Los extremos del barandal empiezan como bordillo bajo y suben (no hay "poste" contra el que clavarse).
              const hr = 1.4 * Math.max(0.3, Math.min(1, (RAIL_IDX - Math.abs(sg.k + 0.5)) / 4));
              return (
                <group key={sd}>
                  {/* Colisión en cápsula: extremos redondos, así las juntas entre tramos no enganchan al coche. */}
                  <CapsuleCollider args={[sg.len / 2, 0.5]} position={[sd * (W + 0.3), Math.max(0.3, hr - 0.7), 0]} rotation={[Math.PI / 2, 0, 0]} />
                  <mesh position={[sd * (W + 0.3), hr / 2 - 0.2, 0]} material={mats.rail} castShadow>
                    <boxGeometry args={[0.6, hr, sg.len]} />
                  </mesh>
                </group>
              );
            })}
          </group>
          {/* Pilares en los extremos del tablero (lejos del camino de abajo). */}
          {sg.deck &&
            Math.abs(sg.k) >= BRIDGE.deck - 2 &&
            sg.k % 2 === 0 &&
            [-1, 1].map((sd) => {
              const ground = arenaHeight(sg.x + Math.cos(sg.yaw) * sd * (W - 1), sg.z - Math.sin(sg.yaw) * sd * (W - 1));
              const h = Math.max(0.5, sg.y - 1.1 - ground + 0.5);
              return (
                <mesh key={sd} position={[sd * (W - 1), -1.1 - h / 2, 0]} material={mats.pillar} castShadow>
                  <boxGeometry args={[1.2, h, 1.2]} />
                </mesh>
              );
            })}
        </group>
      ))}
    </RigidBody>
  );
}

// ── Barandales alrededor de los obstáculos ─────────────────────

const RAIL_COLORS: Record<Biome, { rail: string; post: string }> = {
  bosque: { rail: "#9b6a3f", post: "#6b4426" },
  canon: { rail: "#c4c9cf", post: "#d94a3a" },
  montana: { rail: "#c4c9cf", post: "#3d4350" },
  glaciar: { rail: "#e94b4b", post: "#f4f7fb" },
};
const railPostGeo = new BoxGeometry(0.28, 1.5, 0.28);
const railPlankGeo = new BoxGeometry(0.16, 0.32, 1);

/**
 * Barandal bajo a los dos lados del camino donde hay trampas: obliga a pasar por ellas (no se puede
 * rodear por el campo). Choque en cápsulas (sin esquinas que enganchen) y dibujo en instancias.
 */
function Rails({ tr, zones, biome }: { tr: ArenaTrack; zones: { from: number; to: number }[]; biome: Biome }) {
  const n = tr.path.length;
  const off = ARENA.road + 1.3;
  const data = useMemo(() => {
    const segs: { x: number; y: number; z: number; yaw: number; pitch: number; len: number; key: string }[] = [];
    const posts: { x: number; y: number; z: number }[] = [];
    for (const zn of zones)
      for (const sd of [-1, 1])
        for (let i = zn.from; i <= zn.to; i++) {
          const a = i % n;
          const b = (i + 1) % n;
          const yaw = (k: number) => {
            const p0 = tr.path[(k - 1 + n) % n]!;
            const p1 = tr.path[(k + 1) % n]!;
            return Math.atan2(p1[0] - p0[0], p1[1] - p0[1]);
          };
          const side = (k: number) => {
            const y = yaw(k);
            return [tr.path[k]![0] + Math.cos(y) * off * sd, tr.pathH[k]!, tr.path[k]![1] - Math.sin(y) * off * sd] as const;
          };
          const pa = side(a);
          posts.push({ x: pa[0], y: pa[1], z: pa[2] });
          if (i === zn.to) continue;
          const pb = side(b);
          const len = Math.hypot(pb[0] - pa[0], pb[2] - pa[2]);
          segs.push({ x: (pa[0] + pb[0]) / 2, y: (pa[1] + pb[1]) / 2, z: (pa[2] + pb[2]) / 2, yaw: Math.atan2(pb[0] - pa[0], pb[2] - pa[2]), pitch: Math.atan2(pb[1] - pa[1], len), len, key: `${sd}-${i}` });
        }
    return { segs, posts };
  }, [tr, zones, n, off]);
  const mats = useMemo(() => {
    const c = RAIL_COLORS[biome];
    return { rail: new MeshStandardMaterial({ color: c.rail, roughness: 0.55, metalness: biome === "bosque" ? 0 : 0.4 }), post: new MeshStandardMaterial({ color: c.post, roughness: 0.7 }) };
  }, [biome]);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  const postRef = useRef<InstancedMesh>(null);
  const plankRef = useRef<InstancedMesh>(null);
  useEffect(() => {
    const o = new Object3D();
    const pm = postRef.current;
    if (pm) {
      data.posts.forEach((p, i) => {
        o.position.set(p.x, p.y + 0.35, p.z);
        o.rotation.set(0, 0, 0);
        o.scale.set(1, 1, 1);
        o.updateMatrix();
        pm.setMatrixAt(i, o.matrix);
      });
      pm.instanceMatrix.needsUpdate = true;
      pm.computeBoundingSphere();
    }
    const km = plankRef.current;
    if (km) {
      let j = 0;
      for (const sg of data.segs)
        for (const h of [0.45, 0.95]) {
          o.position.set(sg.x, sg.y + h, sg.z);
          o.rotation.set(-sg.pitch, sg.yaw, 0, "YXZ");
          o.scale.set(1, 1, sg.len + 0.3);
          o.updateMatrix();
          km.setMatrixAt(j++, o.matrix);
        }
      km.instanceMatrix.needsUpdate = true;
      km.computeBoundingSphere();
    }
  }, [data]);
  if (!data.posts.length) return null;
  return (
    <>
      <instancedMesh ref={postRef} args={[railPostGeo, mats.post, data.posts.length]} castShadow />
      <instancedMesh ref={plankRef} args={[railPlankGeo, mats.rail, data.segs.length * 2]} castShadow />
      <RigidBody type="fixed" colliders={false} name="rails">
        {data.segs.map((sg) => (
          <group key={sg.key} position={[sg.x, sg.y, sg.z]} rotation={[0, sg.yaw, 0]}>
            <CapsuleCollider args={[sg.len / 2, 0.45]} position={[0, 0.65, 0]} rotation={[Math.PI / 2 - sg.pitch, 0, 0]} friction={0.3} />
          </group>
        ))}
      </RigidBody>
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
      {hz.megas.map((m, i) => (
        <MegaJump key={i} m={m} biome={biome} />
      ))}
      <PitWatch megas={hz.megas} biome={biome} />
      {hz.tunnels.map((t, i) => (
        <Tunnel key={i} t={t} biome={biome} />
      ))}
      <TunnelDarkness tunnels={hz.tunnels} />
      <BreakWalls list={hz.breakWalls} />
      <ArenaBarrels list={hz.barrels} />
      <IcePatches tr={arenaTracks()[trackId]} />
      <Rails tr={arenaTracks()[trackId]} zones={hz.rails} biome={biome} />
      <Whoops list={hz.whoops} />
      <RepairZones list={hz.repairs} />
      {arenaTracks()[trackId].bridge && <Bridge tr={arenaTracks()[trackId]} />}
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
