"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CylinderCollider, RigidBody } from "@react-three/rapier";
import { Color, InstancedMesh, MeshBasicMaterial, MeshStandardMaterial, Object3D } from "three";
import { carState } from "@/lib/carState";
import { gameAudio } from "@/lib/audio";
import { autopilot } from "@/lib/input";
import { heightAt } from "@/lib/terrain";
import { DESERT_ANGLE, RING_RADIUS, ROAD_WIDTH, SIERRA_ANGLE, ZONES } from "@/lib/world";
import { useGame } from "@/store/useGame";
import { trafficDebug } from "@/lib/traffic";

/**
 * Semáforos en los cruces de la carretera circular (las seis radiales y la entrada a la sierra).
 * Fase A: quien entra o sale por la radial; fase B: quien va por la circular. Si el coche cruza
 * la línea de alto en rojo, aviso "¡Te pasaste el alto!" con chicharra.
 */

/** Ciclo (s): A verde 8 · ámbar 2.5 · todo rojo 1.5 · B verde 8 · ámbar 2.5 · todo rojo 1.5. */
const CYCLE = 24;
type Light = "red" | "yellow" | "green";
function lightFor(group: "A" | "B", t: number): Light {
  const u = group === "A" ? t : (t + 12) % CYCLE;
  return u < 8 ? "green" : u < 10.5 ? "yellow" : "red";
}

interface Approach {
  junction: number;
  group: "A" | "B";
  /** Dirección de marcha de quien se acerca. */
  dir: [number, number];
  stop: [number, number];
  pole: [number, number, number];
}

const HALF = ROAD_WIDTH / 2;
const POLE_H = 4.4;

function buildApproaches(): { approaches: Approach[]; junctions: number } {
  const angles = [...ZONES.map((z) => z.angle), SIERRA_ANGLE, DESERT_ANGLE];
  const out: Approach[] = [];
  angles.forEach((deg, j) => {
    const a = (deg * Math.PI) / 180;
    const d: [number, number] = [Math.cos(a), Math.sin(a)];
    const t: [number, number] = [-Math.sin(a), Math.cos(a)];
    const c: [number, number] = [d[0] * RING_RADIUS, d[1] * RING_RADIUS];
    const add = (dir: [number, number], group: "A" | "B") => {
      const off = HALF + 1.5;
      const stop: [number, number] = [c[0] - dir[0] * off, c[1] - dir[1] * off];
      // A la derecha de quien llega (se circula por la derecha).
      const right: [number, number] = [-dir[1], dir[0]];
      const px = stop[0] + right[0] * (HALF + 1.6);
      const pz = stop[1] + right[1] * (HALF + 1.6);
      out.push({ junction: j, group, dir, stop, pole: [px, heightAt(px, pz), pz] });
    };
    // La sierra y el desierto no tienen radial desde la plaza: allí la fase A es para quien vuelve de ellos.
    if (deg === SIERRA_ANGLE || deg === DESERT_ANGLE) add([-d[0], -d[1]], "A");
    else add(d, "A");
    add(t, "B");
    add([-t[0], -t[1]], "B");
  });
  return { approaches: out, junctions: angles.length };
}

const COLORS: Record<Light, { on: Color; off: Color }> = {
  red: { on: new Color("#ff2a2a").multiplyScalar(2.2), off: new Color("#3a0e0e") },
  yellow: { on: new Color("#ffbf1f").multiplyScalar(2.2), off: new Color("#3a2e0a") },
  green: { on: new Color("#2bff6a").multiplyScalar(2.2), off: new Color("#0b3018") },
};
const ORDER: Light[] = ["red", "yellow", "green"];

const poleMat = new MeshStandardMaterial({ color: "#3b3a42", roughness: 0.5, metalness: 0.6 });
const headMat = new MeshStandardMaterial({ color: "#1d1c22", roughness: 0.6 });
const lampMat = new MeshBasicMaterial({ toneMapped: false });

export default function TrafficLights() {
  const { approaches, junctions } = useMemo(buildApproaches, []);
  trafficDebug.approaches = approaches;
  const poles = useRef<InstancedMesh>(null);
  const heads = useRef<InstancedMesh>(null);
  const lamps = useRef<InstancedMesh>(null);
  const st = useRef({ prev: approaches.map(() => 0), prevLat: approaches.map(() => 0), cooldown: 0 });
  // Desfase de cada cruce para que no cambien todos a la vez.
  const offsets = useMemo(() => Array.from({ length: junctions }, (_, j) => (j * 7.3) % CYCLE), [junctions]);

  useLayoutEffect(() => {
    const o = new Object3D();
    approaches.forEach((ap, i) => {
      const yaw = Math.atan2(-ap.dir[0], -ap.dir[1]); // la cara mira hacia quien llega
      o.rotation.set(0, yaw, 0);
      o.position.set(ap.pole[0], ap.pole[1] + POLE_H / 2, ap.pole[2]);
      o.scale.set(1, 1, 1);
      o.updateMatrix();
      poles.current?.setMatrixAt(i, o.matrix);
      o.position.set(ap.pole[0], ap.pole[1] + POLE_H - 0.45, ap.pole[2]);
      o.updateMatrix();
      heads.current?.setMatrixAt(i, o.matrix);
      ORDER.forEach((_, k) => {
        // Rojo arriba, ámbar en medio, verde abajo; sobre la cara delantera de la caja.
        const fx = -ap.dir[0] * 0.17;
        const fz = -ap.dir[1] * 0.17;
        o.position.set(ap.pole[0] + fx, ap.pole[1] + POLE_H - 0.45 + 0.32 - k * 0.32, ap.pole[2] + fz);
        o.updateMatrix();
        lamps.current?.setMatrixAt(i * 3 + k, o.matrix);
        lamps.current?.setColorAt(i * 3 + k, COLORS[ORDER[k]!].off);
      });
    });
    for (const m of [poles.current, heads.current, lamps.current]) if (m) m.instanceMatrix.needsUpdate = true;
  }, [approaches]);

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const time = state.clock.elapsedTime;
    const m = lamps.current;
    const s = st.current;
    s.cooldown -= dt;
    const p = carState.position;
    const v = carState.velocity;
    approaches.forEach((ap, i) => {
      const light = lightFor(ap.group, (time + offsets[ap.junction]!) % CYCLE);
      trafficDebug.lights[i] = light;
      if (m) ORDER.forEach((c, k) => m.setColorAt(i * 3 + k, c === light ? COLORS[c].on : COLORS[c].off));
      // ¿Cruzó la línea de alto en rojo?
      const rx = p.x - ap.stop[0];
      const rz = p.z - ap.stop[1];
      const along = rx * ap.dir[0] + rz * ap.dir[1];
      const lateral = rx * -ap.dir[1] + rz * ap.dir[0];
      const prev = s.prev[i]!;
      const prevLat = s.prevLat[i]!;
      s.prev[i] = along;
      s.prevLat[i] = lateral;
      // Cruce de la línea entre este fotograma y el anterior (lateral interpolado en el punto de cruce).
      const k = prev < 0 && along >= 0 && along - prev < 40 ? -prev / (along - prev) : -1;
      const latAtLine = k >= 0 ? Math.abs(prevLat + (lateral - prevLat) * k) : Infinity;
      if (latAtLine < HALF + 0.5 && v.x * ap.dir[0] + v.z * ap.dir[1] > 2.5) {
        const game = useGame.getState();
        if (light === "red" && s.cooldown <= 0 && !autopilot.active && !carState.destroyed && game.openPanel === null) {
          s.cooldown = 3;
          game.showNotice("🚦 ¡Te pasaste el alto!", 2600);
          gameAudio.buzzer();
        }
      }
    });
    if (m?.instanceColor) m.instanceColor.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh ref={poles} args={[undefined, undefined, approaches.length]} material={poleMat} castShadow>
        <cylinderGeometry args={[0.08, 0.1, POLE_H, 6]} />
      </instancedMesh>
      <instancedMesh ref={heads} args={[undefined, undefined, approaches.length]} material={headMat} castShadow>
        <boxGeometry args={[0.42, 1.08, 0.3]} />
      </instancedMesh>
      <instancedMesh ref={lamps} args={[undefined, undefined, approaches.length * 3]} material={lampMat}>
        <sphereGeometry args={[0.12, 10, 8]} />
      </instancedMesh>
      <RigidBody type="fixed" colliders={false} name="traffic-lights">
        {approaches.map((ap, i) => (
          <CylinderCollider key={i} args={[POLE_H / 2, 0.14]} position={[ap.pole[0], ap.pole[1] + POLE_H / 2, ap.pole[2]]} />
        ))}
      </RigidBody>
    </group>
  );
}
