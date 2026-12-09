"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { BufferAttribute, BufferGeometry, Color, DodecahedronGeometry, DoubleSide, MeshStandardMaterial, ShaderMaterial } from "three";
import { carState } from "@/lib/carState";
import { gameAudio } from "@/lib/audio";
import { envState } from "@/lib/environment";
import { CREEK, seededRandom } from "@/lib/world";
import { heightAt, waterAt } from "@/lib/terrain";
import { emitParticles } from "./fx/Particles";

const HALF = CREEK.bed + 1.6;

export const vert = /* glsl */ `
  attribute float aFlow;
  varying float vFlow;
  varying float vSide;
  varying vec3 vWorld;
  attribute float aSide;
  void main() {
    vFlow = aFlow;
    vSide = aSide;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
export const frag = /* glsl */ `
  uniform float uTime;
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uFoam;
  uniform float uNight;
  varying float vFlow;
  varying float vSide;
  varying vec3 vWorld;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    float edge = abs(vSide);
    // Corriente: rayas que avanzan a lo largo del cauce + ondas.
    float n = noise(vec2(vFlow * 0.55 - uTime * 1.4, vSide * 2.2)) * 0.6 + noise(vWorld.xz * 0.9 + uTime * 0.35) * 0.4;
    vec3 col = mix(uDeep, uShallow, smoothstep(0.2, 0.95, edge) * 0.8 + n * 0.25);
    float streak = smoothstep(0.72, 0.9, noise(vec2(vFlow * 1.6 - uTime * 2.2, vSide * 5.0)));
    float foam = smoothstep(0.78, 1.0, edge) * (0.5 + 0.5 * n);
    col = mix(col, uFoam, max(streak * 0.45, foam * 0.7));
    col *= mix(1.0, 0.35, uNight);
    float a = mix(0.82, 0.5, smoothstep(0.6, 1.0, edge));
    gl_FragColor = vec4(col, a);
    #include <colorspace_fragment>
  }
`;

/** Polilínea del cauce cada ~1.5 m (para que la superficie siga la altura del agua). */
function densePath() {
  const out: [number, number, number][] = [];
  let acc = 0;
  for (let i = 1; i < CREEK.points.length; i++) {
    const [ax, az] = CREEK.points[i - 1]!;
    const [bx, bz] = CREEK.points[i]!;
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(len / 1.5));
    for (let j = i === 1 ? 0 : 1; j <= n; j++) {
      out.push([ax + ((bx - ax) * j) / n, az + ((bz - az) * j) / n, acc + (len * j) / n]);
    }
    acc += len;
  }
  return out;
}

function useWaterGeometry() {
  return useMemo(() => {
    const path = densePath();
    const pos: number[] = [];
    const flow: number[] = [];
    const side: number[] = [];
    const idx: number[] = [];
    path.forEach(([x, z, s], i) => {
      const prev = path[Math.max(0, i - 1)]!;
      const next = path[Math.min(path.length - 1, i + 1)]!;
      let tx = next[0] - prev[0];
      let tz = next[1] - prev[1];
      const l = Math.hypot(tx, tz) || 1;
      tx /= l;
      tz /= l;
      const y = (waterAt(x, z) ?? heightAt(x, z)) + 0.02;
      for (const sd of [-1, 1]) {
        pos.push(x - tz * HALF * sd, y, z + tx * HALF * sd);
        flow.push(s);
        side.push(sd);
      }
      if (i > 0) {
        const a = (i - 1) * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    });
    // Laguna: abanico de triángulos (aSide = distancia relativa al centro).
    const [px, pz] = CREEK.points[CREEK.points.length - 1]!;
    const py = (waterAt(px, pz) ?? heightAt(px, pz)) + 0.02;
    const base = pos.length / 3;
    const R = CREEK.pondRadius + 1.4;
    const SEG = 28;
    pos.push(px, py, pz);
    flow.push(path[path.length - 1]![2]);
    side.push(0);
    for (let k = 0; k <= SEG; k++) {
      const a = (k / SEG) * Math.PI * 2;
      pos.push(px + Math.cos(a) * R, py, pz + Math.sin(a) * R);
      flow.push(path[path.length - 1]![2] + Math.sin(a * 3) * 2);
      side.push(1);
      if (k > 0) idx.push(base, base + k, base + k + 1);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("aFlow", new BufferAttribute(new Float32Array(flow), 1));
    g.setAttribute("aSide", new BufferAttribute(new Float32Array(side), 1));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
  }, []);
}

/** Piedras de río en las orillas y un manantial rocoso al inicio. */
function Stones() {
  const stones = useMemo(() => {
    const rand = seededRandom(91);
    const path = densePath();
    const out: { p: [number, number, number]; s: number; r: number }[] = [];
    for (let i = 0; i < path.length; i += 3) {
      const [x, z] = path[i]!;
      const next = path[Math.min(path.length - 1, i + 1)]!;
      const ang = Math.atan2(next[1] - z, next[0] - x) + Math.PI / 2;
      for (const sd of [-1, 1]) {
        if (rand() < 0.45) continue;
        const d = HALF + 0.3 + rand() * 1.6;
        const sx = x + Math.cos(ang) * d * sd;
        const sz = z + Math.sin(ang) * d * sd;
        out.push({ p: [sx, heightAt(sx, sz) + 0.05, sz], s: 0.25 + rand() * 0.45, r: rand() * 6 });
      }
    }
    // Manantial: montoncito de rocas grandes donde nace el arroyo.
    const [sx, sz] = CREEK.points[0]!;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.4;
      const px = sx + Math.cos(a) * 3.2;
      const pz = sz + Math.sin(a) * 3.2;
      out.push({ p: [px, heightAt(px, pz) + 0.3, pz], s: 0.8 + rand() * 0.6, r: rand() * 6 });
    }
    return out;
  }, []);
  const geo = useMemo(() => new DodecahedronGeometry(1, 0), []);
  const mat = useMemo(() => new MeshStandardMaterial({ color: "#a39a8c", flatShading: true, roughness: 0.9 }), []);
  return (
    <>
      {stones.map((s, i) => (
        <mesh key={i} geometry={geo} material={mat} position={s.p} rotation={[s.r, s.r * 1.7, 0]} scale={[s.s * 1.3, s.s * 0.6, s.s]} castShadow receiveShadow />
      ))}
    </>
  );
}

/** Salpicaduras y sonido mientras el coche cruza agua (cualquier arroyo o vado: lee carState.water). */
export function WaterSplash() {
  const splashT = useRef(0);
  const wasIn = useRef(false);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    // Salpicaduras en cada rueda mientras el coche cruza el agua.
    const depth = carState.water;
    const speed = Math.abs(carState.speed);
    if (depth > 0.05 && !carState.destroyed) {
      if (!wasIn.current && speed > 3) gameAudio.splash(Math.min(1, speed / 14));
      wasIn.current = true;
      splashT.current -= dt;
      if (speed > 1.5 && splashT.current <= 0) {
        splashT.current = 0.06;
        const k = Math.min(1, speed / 15);
        const wy = waterAt(carState.position.x, carState.position.z) ?? carState.position.y;
        for (const w of carState.rearWheels) {
          emitParticles({
            kind: "smoke",
            position: { x: w.x, y: wy + 0.1, z: w.z },
            count: 2 + Math.round(k * 3),
            spread: 0.8,
            velocity: { x: carState.velocity.x * 0.25, y: 2.5 + k * 3.5, z: carState.velocity.z * 0.25 },
            speedJitter: 1.6 + k * 1.5,
            size: [0.18, 0.4],
            life: [0.35, 0.7],
            grow: 1.4,
            gravity: 14,
            color: "#e9f8ff",
          });
        }
        if (Math.random() < 0.12 * k) gameAudio.splash(0.35 * k + 0.1);
      }
    } else wasIn.current = false;
  });
  return null;
}

/** Material del agua corriendo (franjas que avanzan a lo largo de `aFlow`, espuma en las orillas `aSide`). */
export function creekMaterial(deep = "#2a9fc0", shallow = "#7fd6dd") {
  return new ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new Color(deep) },
      uShallow: { value: new Color(shallow) },
      uFoam: { value: new Color("#f2fbff") },
      uNight: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
}

/** Arroyo con agua animada; al vadearlo, salpica y suena. */
export default function Creek() {
  const geometry = useWaterGeometry();
  const material = useMemo(() => creekMaterial(), []);
  useFrame((_, rawDt) => {
    material.uniforms.uTime!.value += Math.min(rawDt, 0.1);
    material.uniforms.uNight!.value = envState.night;
  });
  return (
    <>
      <mesh geometry={geometry} material={material} renderOrder={1} frustumCulled={false} />
      <Stones />
      <WaterSplash />
    </>
  );
}
