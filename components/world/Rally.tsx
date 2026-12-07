"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { AdditiveBlending, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion } from "three";
import { carState } from "@/lib/carState";
import { gameAudio } from "@/lib/audio";
import { heightAt, LOOKOUT_HEIGHT } from "@/lib/terrain";
import { RALLY } from "@/lib/world";
import { useGame } from "@/store/useGame";
import { useProgress } from "@/store/useProgress";
import { useStunt } from "@/store/useStunt";
import { COUNTDOWN, GHOST_HZ, type GhostFrame, rallyClock, useRally } from "@/store/useRally";
import { CABIN_Z } from "./car/CarModel";
import { FONT } from "./Props";

const CPS = RALLY.checkpoints;
const LAST = CPS.length - 1;
const GATE_HALF = 6;

/** Orientación de cada arco: perpendicular a la dirección por la que se llega. */
const GATES = CPS.map((c, i) => {
  const prev = i === 0 ? RALLY.start.position : CPS[i - 1]!;
  // La meta se cruza al final del camino de tierra (entrando a la explanada).
  const from = i === LAST ? CPS[LAST - 1]! : prev;
  const yaw = Math.atan2(c[0] - from[0], c[1] - from[1]);
  return { x: c[0], z: c[1], yaw, y: heightAt(c[0], c[1]) };
});

// ── Lógica de la carrera ────────────────────────────────────────

function RallyDriver() {
  const ghost = useRef<GhostFrame[]>([]);
  const lastBeep = useRef(COUNTDOWN + 1);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const s = useRally.getState();
    const game = useGame.getState();

    if (s.stage === "countdown") {
      if (game.teleportTo) return; // esperar a que el coche esté en la salida
      const left = Math.max(0, s.countdown - dt);
      const n = Math.ceil(left);
      if (n !== lastBeep.current) {
        lastBeep.current = n;
        gameAudio.chime(n === 0 ? 5 : 1);
      }
      if (left <= 0) {
        rallyClock.time = 0;
        ghost.current = [];
        lastBeep.current = COUNTDOWN + 1;
        s.go();
        useStunt.getState().banner({ title: "¡YA! 🏁", subtitle: "Sigue los arcos amarillos", note: "Meta arriba, en el mirador" });
      } else useRally.setState({ countdown: left });
      return;
    }
    if (s.stage !== "running") return;

    // Abandono: coche destruido o teletransporte desde el menú.
    if (carState.destroyed || (game.teleportTo && game.teleportTo !== "rally")) {
      s.cancel();
      useStunt.getState().banner({ title: "💥 Rally fallido", subtitle: carState.destroyed ? "El coche quedó destruido" : "Saliste del circuito", note: "Inténtalo otra vez con 🏁 Rally" });
      return;
    }
    // Con un panel abierto el coche está congelado: el reloj también.
    if (game.openPanel !== null || game.photoMode) return;

    rallyClock.time += dt;
    const t = rallyClock.time;
    const p = carState.position;
    const q = carState.quaternion;
    if (t * GHOST_HZ >= ghost.current.length) {
      const r = (v: number) => Math.round(v * 1000) / 1000;
      ghost.current.push([r(p.x), r(p.y), r(p.z), r(q.x), r(q.y), r(q.z), r(q.w)]);
    }

    const cp = CPS[s.next];
    if (!cp) return;
    const inside = Math.hypot(cp[0] - p.x, cp[1] - p.z) < RALLY.radius && (s.next !== LAST || p.y > LOOKOUT_HEIGHT - 3);
    if (!inside) return;
    if (s.next === LAST) {
      s.finish({ time: t, splits: [...s.splits, t], ghost: ghost.current });
      useProgress.getState().unlock("rally");
      gameAudio.chime(5);
    } else {
      s.checkpoint(t);
      gameAudio.chime(3);
    }
  });
  return null;
}

// ── Arcos de los puntos de control ──────────────────────────────

const postGeo = new CylinderGeometry(0.22, 0.28, 6, 8);
const beamGeo = new CylinderGeometry(1.4, 1.4, 60, 12, 1, true);

function Gates() {
  const stage = useRally((s) => s.stage);
  const next = useRally((s) => s.next);
  const mats = useMemo(
    () => ({
      next: new MeshStandardMaterial({ color: "#ffb020", emissive: "#ff9a00", emissiveIntensity: 0.6, roughness: 0.5 }),
      later: new MeshStandardMaterial({ color: "#ffffff", transparent: true, opacity: 0.35, roughness: 0.6 }),
      finish: new MeshStandardMaterial({ color: "#16121f", roughness: 0.5 }),
      beam: new MeshBasicMaterial({ color: "#ffb020", transparent: true, opacity: 0.12, blending: AdditiveBlending, depthWrite: false, toneMapped: false }),
    }),
    [],
  );
  const beam = useRef<Mesh>(null);
  useFrame((state) => {
    if (beam.current) mats.beam.opacity = 0.1 + Math.sin(state.clock.elapsedTime * 4) * 0.04;
  });

  if (stage !== "countdown" && stage !== "running") return null;
  return (
    <>
      {GATES.map((g, i) => {
        if (i < next || i > next + 1) return null;
        const isNext = i === next;
        const isFinish = i === LAST;
        const mat = isNext ? mats.next : mats.later;
        return (
          <group key={i} position={[g.x, g.y, g.z]} rotation={[0, g.yaw, 0]}>
            {[-1, 1].map((s) => (
              <mesh key={s} geometry={postGeo} material={isFinish && isNext ? mats.finish : mat} position={[s * GATE_HALF, 3, 0]} castShadow={isNext} />
            ))}
            <mesh material={mat} position={[0, 6.1, 0]}>
              <boxGeometry args={[GATE_HALF * 2 + 0.6, 1.3, 0.25]} />
            </mesh>
            {/* Texto por ambas caras */}
            {[0, Math.PI].map((r) => (
              <Text key={r} font={FONT} fontSize={0.85} position={[0, 6.1, 0]} rotation={[0, r, 0]} translate-z={0.14} color={isNext ? "#16121f" : "#ffffff"} anchorX="center" anchorY="middle">
                {isFinish ? "META" : `${i + 1} / ${LAST}`}
              </Text>
            ))}
            {isNext && <mesh ref={beam} geometry={beamGeo} material={mats.beam} position={[0, 30, 0]} />}
          </group>
        );
      })}
    </>
  );
}

// ── Fantasma del mejor tiempo ───────────────────────────────────

const _qa = new Quaternion();
const _qb = new Quaternion();

function Ghost() {
  const group = useRef<Group>(null);
  const mat = useMemo(() => new MeshBasicMaterial({ color: "#8fd8ff", transparent: true, opacity: 0.32, depthWrite: false, toneMapped: false }), []);

  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const s = useRally.getState();
    const frames = s.best?.ghost;
    if (s.stage !== "running" || !frames || frames.length < 2) {
      g.visible = false;
      return;
    }
    const f = rallyClock.time * GHOST_HZ;
    const i = Math.floor(f);
    if (i >= frames.length - 1) {
      g.visible = false;
      return;
    }
    const a = frames[i]!;
    const b = frames[i + 1]!;
    const k = f - i;
    g.visible = true;
    g.position.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
    _qa.set(a[3], a[4], a[5], a[6]);
    _qb.set(b[3], b[4], b[5], b[6]);
    g.quaternion.copy(_qa.slerp(_qb, k));
  });

  return (
    <group ref={group} visible={false}>
      <mesh material={mat} position={[0, 0.55, 0]}>
        <boxGeometry args={[1.9, 0.75, 4.1]} />
      </mesh>
      <mesh material={mat} position={[0, 1.3, CABIN_Z]}>
        <boxGeometry args={[1.75, 0.8, 2.6]} />
      </mesh>
      {[
        [0.96, 1.35],
        [-0.96, 1.35],
        [0.96, -1.3],
        [-0.96, -1.3],
      ].map(([x, z]) => (
        <mesh key={`${x}${z}`} material={mat} position={[x!, -0.2, z!]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.48, 0.48, 0.4, 14]} />
        </mesh>
      ))}
    </group>
  );
}

/** Rally contrarreloj en el mundo 3D: lógica, arcos y fantasma. */
export default function Rally() {
  return (
    <>
      <RallyDriver />
      <Gates />
      <Ghost />
    </>
  );
}
