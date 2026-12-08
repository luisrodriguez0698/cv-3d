"use client";

import { useGame } from "@/store/useGame";
import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Color, InstancedMesh, Object3D, PointLight, Vector3 } from "three";
import { flashState } from "@/lib/fxState";
import { carState } from "@/lib/carState";

/**
 * Sistema de partículas instanciado con pools fijos (sin asignar memoria por frame).
 * - smoke: humo (derrape, motor dañado, explosión)
 * - fire: fuego y chispas emisivas (las recoge el bloom)
 * Cualquier módulo puede emitir con `emitParticles(...)`.
 */

type Kind = "smoke" | "fire";

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  size: number;
  grow: number;
  gravity: number;
  r: number;
  g: number;
  b: number;
}

const POOL: Record<Kind, number> = { smoke: 160, fire: 120 };

const pools: Record<Kind, { list: Particle[]; cursor: number }> = {
  smoke: { list: [], cursor: 0 },
  fire: { list: [], cursor: 0 },
};
for (const kind of Object.keys(POOL) as Kind[]) {
  pools[kind].list = Array.from({ length: POOL[kind] }, () => ({
    x: 0, y: -100, z: 0, vx: 0, vy: 0, vz: 0, life: 1, max: 1, size: 0, grow: 1, gravity: 0, r: 1, g: 1, b: 1,
  }));
}

const _c = new Color();

export interface EmitOptions {
  kind: Kind;
  position: Vector3 | { x: number; y: number; z: number };
  count?: number;
  /** Dispersión de posición inicial. */
  spread?: number;
  /** Velocidad base y aleatoriedad. */
  velocity?: { x: number; y: number; z: number };
  speedJitter?: number;
  life?: [number, number];
  size?: [number, number];
  grow?: number;
  gravity?: number;
  color?: string;
}

export function emitParticles(o: EmitOptions) {
  const pool = pools[o.kind];
  const count = o.count ?? 1;
  const [lmin, lmax] = o.life ?? [0.6, 1.2];
  const [smin, smax] = o.size ?? [0.3, 0.6];
  const j = o.speedJitter ?? 1;
  const spread = o.spread ?? 0.3;
  _c.set(o.color ?? (o.kind === "smoke" ? "#f2ede6" : "#ffb347"));
  for (let i = 0; i < count; i++) {
    const p = pool.list[pool.cursor]!;
    pool.cursor = (pool.cursor + 1) % pool.list.length;
    p.x = o.position.x + (Math.random() - 0.5) * spread;
    p.y = o.position.y + (Math.random() - 0.5) * spread;
    p.z = o.position.z + (Math.random() - 0.5) * spread;
    p.vx = (o.velocity?.x ?? 0) + (Math.random() - 0.5) * 2 * j;
    p.vy = (o.velocity?.y ?? 0) + (Math.random() - 0.5) * 2 * j;
    p.vz = (o.velocity?.z ?? 0) + (Math.random() - 0.5) * 2 * j;
    p.life = 0;
    p.max = lmin + Math.random() * (lmax - lmin);
    p.size = smin + Math.random() * (smax - smin);
    p.grow = o.grow ?? 2;
    p.gravity = o.gravity ?? 0;
    p.r = _c.r;
    p.g = _c.g;
    p.b = _c.b;
  }
}

function ParticleLayer({ kind }: { kind: Kind }) {
  const ref = useRef<InstancedMesh>(null);
  const dummy = useMemo(() => new Object3D(), []);
  const color = useMemo(() => new Color(), []);
  const pool = pools[kind];

  // Crear el buffer de color por instancia antes del primer render (el shader lo necesita al compilar).
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    color.set("#ffffff");
    for (let i = 0; i < pool.list.length; i++) mesh.setColorAt(i, color);
  }, [color, pool]);

  useFrame((_, rawDt) => {
    const mesh = ref.current;
    if (!mesh) return;
    const dt = Math.min(rawDt, 0.05);
    for (let i = 0; i < pool.list.length; i++) {
      const p = pool.list[i]!;
      let scale = 0;
      if (p.life < p.max) {
        p.life += dt;
        p.vy -= p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        // Fricción del aire.
        const drag = 1 - Math.min(dt * 1.5, 0.5);
        p.vx *= drag;
        p.vz *= drag;
        const k = Math.min(p.life / p.max, 1);
        scale = k >= 1 ? 0 : p.size * (0.5 + k * p.grow) * (1 - k * k);
        // El fuego se oscurece hacia humo al final de su vida.
        // Fuego: muy brillante al nacer (bloom) y se apaga hacia brasas oscuras.
        if (kind === "fire") {
          const heat = 3 * (1 - k) ** 2 + 0.15;
          color.setRGB(p.r * heat, p.g * heat * (1 - k * 0.7), p.b * heat * (1 - k));
        }
        else color.setRGB(p.r, p.g, p.b);
        mesh.setColorAt(i, color);
      }
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.life * 2, p.life * 3, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, pool.list.length]} frustumCulled={false}>
      <icosahedronGeometry args={[1, 0]} />
      {kind === "smoke" ? (
        <meshStandardMaterial flatShading roughness={1} transparent opacity={0.85} depthWrite={false} />
      ) : (
        <meshBasicMaterial toneMapped={false} />
      )}
    </instancedMesh>
  );
}

/** Emisores continuos ligados al coche: derrape y motor dañado. */
function CarEmitters() {
  const acc = useRef({ drift: 0, engine: 0 });
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    if (carState.drifting) {
      acc.current.drift += dt * 40;
      while (acc.current.drift >= 1) {
        acc.current.drift -= 1;
        const w = carState.rearWheels[Math.random() < 0.5 ? 0 : 1];
        emitParticles({ kind: "smoke", position: { x: w.x, y: w.y - 0.25, z: w.z }, velocity: { x: 0, y: 1, z: 0 }, speedJitter: 0.4, size: [0.3, 0.55], life: [0.6, 1.1], grow: 2.2 });
      }
    }
    // Humo gris → negro y fuego según la salud del motor.
    const h = carState.health;
    if (h < 60) {
      const rate = carState.destroyed ? 30 : h < 25 ? 22 : 10;
      acc.current.engine += dt * rate;
      while (acc.current.engine >= 1) {
        acc.current.engine -= 1;
        const dark = carState.destroyed || h < 30;
        emitParticles({
          kind: "smoke",
          position: carState.engine,
          velocity: { x: carState.velocity.x * 0.3, y: 2.2, z: carState.velocity.z * 0.3 },
          speedJitter: 0.5,
          size: dark ? [0.45, 0.8] : [0.3, 0.55],
          life: [0.9, 1.6],
          grow: 2.5,
          color: dark ? "#3b3640" : "#b9b4ae",
        });
        if (h < 25 || carState.destroyed) {
          emitParticles({ kind: "fire", position: carState.engine, velocity: { x: 0, y: 2.5, z: 0 }, speedJitter: 0.6, size: [0.2, 0.38], life: [0.25, 0.5], grow: 0.8, color: "#ff9a3c" });
        }
      }
    }
  });
  return null;
}

/** Luz del destello de las explosiones. */
function ExplosionFlash() {
  const light = useRef<PointLight>(null);
  useFrame((_, dt) => {
    const l = light.current;
    if (!l) return;
    flashState.intensity = Math.max(0, flashState.intensity - dt * 2.5);
    l.intensity = flashState.intensity * 700;
    l.position.copy(flashState.position);
  });
  return <pointLight ref={light} color="#ff8a3c" intensity={0} distance={45} decay={1.6} />;
}

export default function Particles() {
  const quality = useGame((s) => s.quality);
  return (
    <>
      {quality === "high" && <ExplosionFlash />}
      <ParticleLayer kind="smoke" />
      <ParticleLayer kind="fire" />
      <CarEmitters />
    </>
  );
}
