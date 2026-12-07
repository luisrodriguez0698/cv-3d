"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  DoubleSide,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Points,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from "three";
import { carState } from "@/lib/carState";
import { envState } from "@/lib/environment";
import { hornPressed } from "@/lib/input";
import { gameAudio } from "@/lib/audio";
import { heightAt, waterAt } from "@/lib/terrain";
import { isFreeSpot, seededRandom } from "@/lib/world";
import { useGame } from "@/store/useGame";

/** Claros de pasto donde pueden estar los animales (deterministas). */
const MEADOWS: [number, number][] = (() => {
  const rand = seededRandom(404);
  const out: [number, number][] = [];
  for (let i = 0; i < 400 && out.length < 26; i++) {
    const a = rand() * Math.PI * 2;
    const r = 28 + rand() * 82;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (!isFreeSpot(x, z, 2) || heightAt(x, z) > 9 || waterAt(x, z) !== null) continue;
    if (out.some(([ox, oz]) => Math.hypot(ox - x, oz - z) < 22)) continue;
    out.push([x, z]);
  }
  return out;
})();

/** Estado de los animales para pruebas (?debug). */
export const wildlifeDebug: { deer: unknown[]; flocks: unknown[] } = { deer: [], flocks: [] };

const carDist = (x: number, z: number) => Math.hypot(x - carState.position.x, z - carState.position.z);
const smooth = (t: number) => t * t * (3 - 2 * t);

// ── Pájaros ─────────────────────────────────────────────────────

const FLOCKS = 6;
const PER_FLOCK = 7;
const BIRDS = FLOCKS * PER_FLOCK;

interface Flock {
  home: number;
  from: [number, number];
  to: [number, number];
  /** 0..1 avance del vuelo; < 0 = posados. */
  u: number;
  dur: number;
}

const _o = new Object3D();
const _m = new Matrix4();
const _wing = new Matrix4();
const _e = new Euler();
const _q = new Quaternion();
const _v = new Vector3();
const _s = new Vector3(1, 1, 1);

function Birds() {
  const body = useRef<InstancedMesh>(null);
  const wingL = useRef<InstancedMesh>(null);
  const wingR = useRef<InstancedMesh>(null);
  const flocks = useRef<Flock[]>(
    Array.from({ length: FLOCKS }, (_, i) => {
      const h = (i * 4) % MEADOWS.length;
      return { home: h, from: MEADOWS[h]!, to: MEADOWS[h]!, u: -1, dur: 1 };
    }),
  );
  // Posición relativa de cada pájaro en la bandada y su fase de aleteo.
  const birds = useMemo(() => {
    const rand = seededRandom(77);
    return Array.from({ length: BIRDS }, () => ({ ox: (rand() - 0.5) * 5, oz: (rand() - 0.5) * 5, oy: rand() * 2.5, phase: rand() * 10, yaw: rand() * 6.28, speed: 0.8 + rand() * 0.4 }));
  }, []);
  const geos = useMemo(() => {
    const b = new ConeGeometry(0.11, 0.42, 5).rotateX(Math.PI / 2);
    // Ala: triángulo plano que sale del cuerpo hacia +X (la derecha se refleja con escala -1).
    const w = new BufferGeometry();
    w.setAttribute("position", new BufferAttribute(new Float32Array([0, 0, 0.12, 0.5, 0, -0.05, 0, 0, -0.14]), 3));
    w.computeVertexNormals();
    return { b, w };
  }, []);
  const mat = useMemo(() => new MeshStandardMaterial({ color: "#3d3a44", roughness: 0.8, side: DoubleSide }), []);
  const lastHorn = useRef(false);
  wildlifeDebug.flocks = flocks.current;

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const t = state.clock.elapsedTime;
    const horn = hornPressed() && !lastHorn.current;
    lastHorn.current = hornPressed();
    const carFast = Math.abs(carState.speed) > 1;

    flocks.current.forEach((f, fi) => {
      if (f.u < 0) {
        const [hx, hz] = f.from;
        const d = carDist(hx, hz);
        if ((d < 17 && carFast) || (horn && d < 45)) {
          // Escapar a otro claro lejos del coche.
          const used = new Set(flocks.current.map((o) => o.home));
          let best = f.home;
          let bestScore = -Infinity;
          MEADOWS.forEach((m, i) => {
            if (used.has(i)) return;
            const away = carDist(m[0], m[1]);
            const travel = Math.hypot(m[0] - hx, m[1] - hz);
            const score = Math.min(away, 90) - Math.abs(travel - 60) * 0.4;
            if (away > 45 && score > bestScore) {
              bestScore = score;
              best = i;
            }
          });
          f.home = best;
          f.to = MEADOWS[best]!;
          f.dur = Math.max(5, Math.hypot(f.to[0] - hx, f.to[1] - hz) / 11);
          f.u = 0;
          if (d < 30) gameAudio.flutter(1 - d / 30);
        }
      } else {
        f.u += dt / f.dur;
        if (f.u >= 1) {
          f.from = f.to;
          f.u = -1;
        }
      }
      const flying = f.u >= 0;
      const k = flying ? smooth(Math.min(1, f.u)) : 0;
      const cx = f.from[0] + (f.to[0] - f.from[0]) * k;
      const cz = f.from[1] + (f.to[1] - f.from[1]) * k;
      // Arco de vuelo: sube rápido al despegar y baja al final.
      const lift = flying ? Math.sin(Math.PI * Math.min(1, f.u)) * 20 + (f.u < 0.15 ? 0 : 0) : 0;
      const dirYaw = Math.atan2(f.to[0] - f.from[0], f.to[1] - f.from[1]);

      for (let j = 0; j < PER_FLOCK; j++) {
        const i = fi * PER_FLOCK + j;
        const b = birds[i]!;
        const spread = flying ? 1 + Math.sin(Math.PI * f.u) * 1.2 : 1;
        const x = cx + b.ox * spread + (flying ? Math.sin(t * 1.3 + b.phase) * 1.2 : 0);
        const z = cz + b.oz * spread + (flying ? Math.cos(t * 1.1 + b.phase) * 1.2 : 0);
        const ground = heightAt(x, z);
        let y: number;
        let flap: number;
        if (flying) {
          y = ground + 0.2 + lift + b.oy * Math.sin(Math.PI * f.u) + Math.sin(t * 2 + b.phase) * 0.4;
          flap = Math.sin(t * 22 * b.speed + b.phase) * 0.9;
          _e.set(-0.12 + Math.sin(t * 2 + b.phase) * 0.08, dirYaw, Math.sin(t * 1.5 + b.phase) * 0.25);
        } else {
          // Posados: picotean y dan saltitos.
          const peck = Math.max(0, Math.sin(t * 3.2 * b.speed + b.phase));
          y = ground + 0.12 + Math.max(0, Math.sin(t * 1.7 + b.phase * 3)) ** 8 * 0.18;
          flap = 1.25; // alas plegadas sobre el lomo
          _e.set(0.5 * peck * peck, b.yaw + Math.sin(t * 0.3 + b.phase) * 0.6, 0);
        }
        _q.setFromEuler(_e);
        _v.set(x, y, z);
        _m.compose(_v, _q, _s.set(1.5, 1.5, 1.5));
        body.current?.setMatrixAt(i, _m);
        _wing.makeRotationZ(flap);
        wingL.current?.setMatrixAt(i, _o.matrix.copy(_m).multiply(_wing));
        _wing.makeRotationZ(-flap).multiply(_o.matrix.makeScale(-1, 1, 1));
        wingR.current?.setMatrixAt(i, _o.matrix.copy(_m).multiply(_wing));
      }
    });
    for (const r of [body, wingL, wingR]) if (r.current) r.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh ref={body} args={[geos.b, mat, BIRDS]} frustumCulled={false} castShadow />
      <instancedMesh ref={wingL} args={[geos.w, mat, BIRDS]} frustumCulled={false} />
      <instancedMesh ref={wingR} args={[geos.w, mat, BIRDS]} frustumCulled={false} />
    </>
  );
}

// ── Venados ─────────────────────────────────────────────────────

const DEER = 6;
type DeerMode = "graze" | "alert" | "flee";

interface DeerState {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  mode: DeerMode;
  timer: number;
  wander: number;
  phase: number;
  head: number;
}

const deerMat = new MeshStandardMaterial({ color: "#b07a48", roughness: 0.9, flatShading: true });
const deerLight = new MeshStandardMaterial({ color: "#f1e4cf", roughness: 0.9, flatShading: true });
const deerDark = new MeshStandardMaterial({ color: "#3b2a1e", roughness: 0.9, flatShading: true });
const antlerMat = new MeshStandardMaterial({ color: "#d8c6a2", roughness: 0.8, flatShading: true });
const G = {
  body: new BoxGeometry(0.55, 0.55, 1.25),
  belly: new BoxGeometry(0.45, 0.12, 0.95),
  neck: new BoxGeometry(0.24, 0.62, 0.26).translate(0, 0.3, 0),
  head: new BoxGeometry(0.26, 0.26, 0.48).translate(0, 0.08, 0.16),
  nose: new BoxGeometry(0.14, 0.12, 0.08),
  ear: new BoxGeometry(0.05, 0.18, 0.1),
  leg: new BoxGeometry(0.11, 0.78, 0.11).translate(0, -0.39, 0),
  hoof: new BoxGeometry(0.12, 0.08, 0.13),
  tail: new BoxGeometry(0.14, 0.2, 0.08),
  antler: new BoxGeometry(0.04, 0.42, 0.04).translate(0, 0.21, 0),
  tine: new BoxGeometry(0.035, 0.2, 0.035).translate(0, 0.1, 0),
};

function DeerModel({ stag, refs }: { stag: boolean; refs: { root: (g: Group | null) => void; neck: (g: Group | null) => void; legs: ((g: Group | null) => void)[] } }) {
  const legPos: [number, number, number][] = [
    [0.18, 0, 0.45],
    [-0.18, 0, 0.45],
    [0.18, 0, -0.45],
    [-0.18, 0, -0.45],
  ];
  return (
    <group ref={refs.root}>
      <group position={[0, 1.05, 0]}>
        <mesh geometry={G.body} material={deerMat} castShadow />
        <mesh geometry={G.belly} material={deerLight} position={[0, -0.27, 0]} />
        <mesh geometry={G.tail} material={deerLight} position={[0, 0.12, -0.66]} rotation-x={-0.5} />
        {legPos.map((p, i) => (
          <group key={i} ref={refs.legs[i]} position={[p[0], -0.18, p[2]]}>
            <mesh geometry={G.leg} material={deerMat} castShadow />
            <mesh geometry={G.hoof} material={deerDark} position={[0, -0.8, 0.01]} />
          </group>
        ))}
        <group ref={refs.neck} position={[0, 0.2, 0.52]}>
          <mesh geometry={G.neck} material={deerMat} rotation-x={0.35} />
          <group position={[0, 0.58, 0.2]}>
            <mesh geometry={G.head} material={deerMat} />
            <mesh geometry={G.nose} material={deerDark} position={[0, 0.05, 0.42]} />
            {[-1, 1].map((s) => (
              <mesh key={s} geometry={G.ear} material={deerMat} position={[s * 0.15, 0.25, -0.02]} rotation-z={s * -0.6} />
            ))}
            {stag &&
              [-1, 1].map((s) => (
                <group key={s} position={[s * 0.08, 0.2, 0]} rotation={[-0.25, 0, s * -0.35]}>
                  <mesh geometry={G.antler} material={antlerMat} />
                  <mesh geometry={G.tine} material={antlerMat} position={[0, 0.2, 0]} rotation-x={0.8} />
                  <mesh geometry={G.tine} material={antlerMat} position={[0, 0.34, 0]} rotation-z={s * -0.7} />
                </group>
              ))}
          </group>
        </group>
      </group>
    </group>
  );
}

function Deer() {
  const deer = useRef<DeerState[]>(
    (() => {
      const rand = seededRandom(1234);
      return Array.from({ length: DEER }, (_, i) => {
        const [x, z] = MEADOWS[(i * 5 + 2) % MEADOWS.length]!;
        return { x, z, yaw: rand() * 6.28, speed: 0, mode: "graze" as DeerMode, timer: rand() * 4, wander: 0, phase: rand() * 10, head: 0 };
      });
    })(),
  );
  wildlifeDebug.deer = deer.current;
  const roots = useRef<(Group | null)[]>([]);
  const necks = useRef<(Group | null)[]>([]);
  const legs = useRef<(Group | null)[][]>(Array.from({ length: DEER }, () => []));
  const refs = useMemo(
    () =>
      Array.from({ length: DEER }, (_, i) => ({
        root: (g: Group | null) => void (roots.current[i] = g),
        neck: (g: Group | null) => void (necks.current[i] = g),
        legs: [0, 1, 2, 3].map((k) => (g: Group | null) => void (legs.current[i]![k] = g)),
      })),
    [],
  );

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const t = state.clock.elapsedTime;
    const horn = hornPressed();
    const carV = Math.abs(carState.speed);

    deer.current.forEach((d, i) => {
      const dist = carDist(d.x, d.z);
      const awayYaw = Math.atan2(d.x - carState.position.x, d.z - carState.position.z);
      // Decidir qué hacer según lo cerca y lo rápido que viene la camioneta.
      const scared = dist < 22 || (horn && dist < 55) || (carV > 14 && dist < 40);
      if (scared && !carState.destroyed) {
        d.mode = "flee";
        d.timer = 3;
      } else if (d.mode === "flee") {
        d.timer -= dt;
        if (d.timer <= 0 && dist > 60) d.mode = "graze";
      } else if (dist < 38) d.mode = "alert";
      else if (d.mode === "alert") d.mode = "graze";

      let target = 0;
      let wantYaw = d.yaw;
      if (d.mode === "flee") {
        target = 10.5;
        wantYaw = awayYaw + Math.sin(t * 0.7 + d.phase) * 0.5;
      } else if (d.mode === "alert") {
        wantYaw = awayYaw + Math.PI; // mirar hacia la camioneta
      } else {
        d.timer -= dt;
        if (d.timer <= 0) {
          d.timer = 3 + Math.random() * 6;
          d.wander = Math.random() < 0.5 ? 0 : 0.6;
          d.yaw += (Math.random() - 0.5) * 1.8;
        }
        target = d.wander;
        wantYaw = d.yaw;
      }
      // No salir de la isla ni meterse en la montaña alta.
      const r = Math.hypot(d.x, d.z);
      if (r > 112) wantYaw = Math.atan2(-d.x, -d.z);
      const dy = Math.atan2(Math.sin(wantYaw - d.yaw), Math.cos(wantYaw - d.yaw));
      d.yaw += dy * Math.min(1, dt * (d.mode === "flee" ? 4 : 2));
      d.speed += (target - d.speed) * Math.min(1, dt * (d.mode === "flee" ? 3 : 1.5));
      d.x += Math.sin(d.yaw) * d.speed * dt;
      d.z += Math.cos(d.yaw) * d.speed * dt;

      const run = d.speed > 4;
      d.phase += dt * (run ? d.speed * 1.15 : d.speed * 4);
      const g = roots.current[i];
      if (!g) return;
      const ground = heightAt(d.x, d.z);
      // Galope a saltos (todas las patas a la vez) o paso tranquilo.
      const hop = run ? Math.abs(Math.sin(d.phase)) * 0.55 : 0;
      g.position.set(d.x, ground + hop, d.z);
      g.rotation.set(run ? Math.cos(d.phase) * 0.18 : 0, d.yaw, 0);
      // Cabeza: abajo pastando, arriba alerta / corriendo.
      const headTarget = d.mode === "graze" && d.speed < 0.3 ? 1 : 0;
      d.head += (headTarget - d.head) * Math.min(1, dt * 2.5);
      const n = necks.current[i];
      if (n) n.rotation.set(d.head * 1.35 + (d.mode === "graze" ? Math.sin(t * 2 + d.phase) * 0.05 * d.head : 0), 0, 0);
      legs.current[i]!.forEach((l, k) => {
        if (!l) return;
        const front = k < 2;
        if (run) l.rotation.x = Math.sin(d.phase + (front ? 0 : Math.PI)) * 0.85;
        else l.rotation.x = Math.sin(d.phase + (k % 2 ? Math.PI : 0) + (front ? 0 : Math.PI / 2)) * 0.35 * Math.min(1, d.speed * 2);
      });
    });
  });

  return (
    <>
      {refs.map((r, i) => (
        <DeerModel key={i} stag={i % 2 === 0} refs={r} />
      ))}
    </>
  );
}

// ── Mariposas (día) y luciérnagas (noche) ───────────────────────

const BUTTERFLIES = 36;
const FIREFLIES = 160;
const CELL = 46; // los bichitos viven en una celda que se repite alrededor del coche

const wrap = (v: number, c: number) => ((((v - c) % CELL) + CELL * 1.5) % CELL) - CELL / 2 + c;

function Butterflies() {
  const mesh = useRef<InstancedMesh>(null);
  const data = useMemo(() => {
    const rand = seededRandom(5);
    const palette = ["#ffcf3f", "#ff8a3d", "#f5f5ff", "#7fc6ff", "#ff7fb8"];
    return Array.from({ length: BUTTERFLIES }, () => ({ x: (rand() - 0.5) * CELL, z: (rand() - 0.5) * CELL, ph: rand() * 10, sp: 0.7 + rand() * 0.6, c: new Color(palette[Math.floor(rand() * palette.length)]!) }));
  }, []);
  const geo = useMemo(() => {
    // Dos alas en "V" (se abren y cierran escalando X).
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array([0, 0, 0.1, 0.22, 0.02, 0.12, 0.18, 0, -0.1, 0, 0, 0.1, -0.22, 0.02, 0.12, -0.18, 0, -0.1]), 3));
    g.computeVertexNormals();
    return g;
  }, []);
  const mat = useMemo(() => new MeshBasicMaterial({ side: DoubleSide, toneMapped: false }), []);
  const set = useRef(false);

  useFrame((state) => {
    const m = mesh.current;
    if (!m) return;
    const day = 1 - envState.night;
    m.visible = day > 0.4 && envState.rain < 0.4 && useGame.getState().phase === "playing";
    if (!m.visible) return;
    if (!set.current) {
      data.forEach((b, i) => m.setColorAt(i, b.c));
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      set.current = true;
    }
    const t = state.clock.elapsedTime;
    const cx = carState.position.x;
    const cz = carState.position.z;
    data.forEach((b, i) => {
      const x = wrap(b.x + Math.sin(t * 0.3 * b.sp + b.ph) * 4, cx);
      const z = wrap(b.z + Math.cos(t * 0.25 * b.sp + b.ph) * 4, cz);
      const away = Math.hypot(x - cx, z - cz) < 5 ? 1.5 : 0; // se apartan del coche
      _o.position.set(x, heightAt(x, z) + 0.7 + Math.sin(t * 1.7 + b.ph) * 0.35 + away, z);
      _o.rotation.set(0, t * 0.4 * b.sp + b.ph, 0);
      const flap = 0.25 + Math.abs(Math.sin(t * 14 * b.sp + b.ph)) * 0.95;
      _o.scale.set(flap * 1.4, 1.4, 1.4);
      _o.updateMatrix();
      m.setMatrixAt(i, _o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });

  return <instancedMesh ref={mesh} args={[geo, mat, BUTTERFLIES]} frustumCulled={false} />;
}

function Fireflies() {
  const points = useRef<Points>(null);
  const { geo, mat, base } = useMemo(() => {
    const rand = seededRandom(9);
    const base = Array.from({ length: FIREFLIES }, () => ({ x: (rand() - 0.5) * CELL, z: (rand() - 0.5) * CELL, h: 0.4 + rand() * 2.2, ph: rand() * 20 }));
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(FIREFLIES * 3), 3));
    g.setAttribute("aPhase", new BufferAttribute(new Float32Array(base.map((b) => b.ph)), 1));
    const m = new ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute float aPhase;
        uniform float uTime;
        varying float vGlow;
        void main() {
          vGlow = pow(max(0.0, sin(uTime * 1.6 + aPhase)), 3.0);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = (2.0 + vGlow * 7.0) * (25.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uAlpha;
        varying float vGlow;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d) * (0.25 + vGlow) * uAlpha;
          gl_FragColor = vec4(vec3(0.85, 1.0, 0.45) * (1.0 + vGlow), a);
        }`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    return { geo: g, mat: m, base };
  }, []);

  useFrame((state) => {
    const p = points.current;
    if (!p) return;
    const a = Math.max(0, (envState.night - 0.35) / 0.65) * (1 - envState.rain);
    mat.uniforms.uAlpha!.value = a;
    p.visible = a > 0.01;
    if (!p.visible) return;
    const t = state.clock.elapsedTime;
    mat.uniforms.uTime!.value = t;
    const pos = geo.getAttribute("position") as BufferAttribute;
    const cx = carState.position.x;
    const cz = carState.position.z;
    base.forEach((b, i) => {
      const x = wrap(b.x + Math.sin(t * 0.2 + b.ph) * 2.5, cx);
      const z = wrap(b.z + Math.cos(t * 0.17 + b.ph) * 2.5, cz);
      pos.setXYZ(i, x, heightAt(x, z) + b.h + Math.sin(t * 0.8 + b.ph) * 0.4, z);
    });
    pos.needsUpdate = true;
  });

  return <points ref={points} geometry={geo} material={mat} frustumCulled={false} />;
}

/** Fauna de la isla: pájaros que salen volando, venados que huyen y bichitos según la hora. */
export default function Wildlife() {
  const quality = useGame((s) => s.quality);
  return (
    <>
      <Birds />
      <Deer />
      {quality !== "low" && <Butterflies />}
      <Fireflies />
    </>
  );
}
