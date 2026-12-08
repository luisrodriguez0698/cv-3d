"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedMesh, MeshStandardMaterial, Object3D, Vector3 } from "three";
import { carState } from "@/lib/carState";
import { BEACH_START, heightAt } from "@/lib/terrain";
import { LOOKOUT, PLAZA_RADIUS, PROP_SPOTS, RAMPS, ZONES, ZONE_PAD_RADIUS, isOnRoad, seededRandom, trailDistance, TRAIL, CREEK, creekDistance, mudAt } from "@/lib/world";
import { useGame, type Quality } from "@/store/useGame";

/** Matas de pasto por calidad (cada mata = 4 hojas). */
const COUNT: Record<Quality, number> = { high: 16000, medium: 9000, low: 3500 };

/** Una mata: 4 hojas triangulares un poco inclinadas, base oscura y punta clara. */
function tuftGeometry() {
  const blades = 4;
  const pos: number[] = [];
  const col: number[] = [];
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI + i * 0.4;
    const cx = Math.cos(a);
    const sz = Math.sin(a);
    const w = 0.07;
    const lean = 0.12 * (i % 2 ? 1 : -1);
    const ox = Math.cos(a + 1.3) * 0.08;
    const oz = Math.sin(a + 1.3) * 0.08;
    const h = 0.75 + (i % 3) * 0.15;
    pos.push(ox - cx * w, 0, oz - sz * w, ox + cx * w, 0, oz + sz * w, ox + Math.sin(a) * lean, h, oz - Math.cos(a) * lean);
    col.push(0.55, 0.55, 0.55, 0.55, 0.55, 0.55, 1.15, 1.15, 1.15);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  // Normales hacia arriba: el pasto se ilumina parejo (como en los juegos low-poly).
  const n = new Float32Array(pos.length);
  for (let i = 1; i < n.length; i += 3) n[i] = 1;
  g.setAttribute("normal", new BufferAttribute(n, 3));
  return g;
}

/** Ruido barato para manchas de pasto (densidad) y zonas doradas. */
const patch = (x: number, z: number, f: number, o: number) =>
  (Math.sin(x * f + o) * Math.cos(z * f * 1.3 - o) + Math.sin((x + z) * f * 0.7 + o * 2) * 0.6) * 0.5 + 0.5;

function canGrow(x: number, z: number) {
  const r = Math.hypot(x, z);
  if (r < PLAZA_RADIUS + 3 || r > BEACH_START - 4) return false;
  if (isOnRoad(x, z) || isOnRoad(x + 1.2, z) || isOnRoad(x - 1.2, z) || isOnRoad(x, z + 1.2) || isOnRoad(x, z - 1.2)) return false;
  for (const zone of ZONES) if (Math.hypot(x - zone.position[0], z - zone.position[1]) < ZONE_PAD_RADIUS - 4) return false;
  for (const ramp of RAMPS) if (Math.hypot(x - ramp.position[0], z - ramp.position[1]) < 7) return false;
  for (const p of PROP_SPOTS) if (Math.hypot(x - p[0], z - p[1]) < 3) return false;
  if (trailDistance(x, z).d < TRAIL.width / 2 + 0.4) return false;
  if (creekDistance(x, z).d < CREEK.bed + 3.5) return false;
  if (mudAt(x, z) > 0) return false;
  if (Math.hypot(x - LOOKOUT.position[0], z - LOOKOUT.position[1]) < LOOKOUT.radius) return false;
  // Nada de pasto en roca ni nieve.
  const h = heightAt(x, z);
  if (h > 11) return false;
  const slope = Math.abs(heightAt(x + 1, z) - h) + Math.abs(heightAt(x, z + 1) - h);
  return slope < 0.9;
}

const GREENS = ["#6fbf4f", "#7fcb58", "#5fae45", "#8ad35f"].map((c) => new Color(c));
const GOLDS = ["#d8b55a", "#e3c46b", "#c9a24b", "#b9c25a"].map((c) => new Color(c));

/**
 * Pasto alto instanciado: se mece con el viento y se aplasta alrededor de la camioneta
 * (todo en el shader de vértices; en la CPU solo se actualizan dos uniforms por frame).
 */
export default function Grass() {
  const quality = useGame((s) => s.quality);
  const count = COUNT[quality];
  const ref = useRef<InstancedMesh>(null);
  const geo = useMemo(() => tuftGeometry(), []);
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uCar: { value: new Vector3(0, -100, 0) } }), []);
  const mat = useMemo(() => {
    const m = new MeshStandardMaterial({ vertexColors: true, roughness: 1, side: DoubleSide });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uniforms.uTime;
      shader.uniforms.uCar = uniforms.uCar;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uTime;\nuniform vec3 uCar;")
        .replace(
          "#include <project_vertex>",
          /* glsl */ `
          vec4 wp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp;
          #endif
          wp = modelMatrix * wp;
          float k = clamp(transformed.y, 0.0, 1.2);
          // Viento: dos ondas que recorren el campo.
          float gust = sin(uTime * 1.3 + wp.x * 0.09 + wp.z * 0.05) * 0.5 + 0.5;
          float wave = sin(uTime * 3.1 + wp.x * 0.7 + wp.z * 0.45);
          wp.x += (wave * 0.08 + gust * 0.22) * k * k;
          wp.z += (wave * 0.05 + gust * 0.1) * k * k;
          // La camioneta aplasta y aparta el pasto a su paso.
          vec2 away = wp.xz - uCar.xz;
          float d = length(away);
          float push = (1.0 - smoothstep(1.2, 2.8, d)) * step(abs(wp.y - uCar.y), 3.0);
          wp.xz += normalize(away + 1e-4) * push * 0.6 * k;
          wp.y -= push * 0.55 * k;
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          `,
        );
    };
    return m;
  }, [uniforms]);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const rand = seededRandom(77);
    const o = new Object3D();
    const c = new Color();
    let placed = 0;
    let guard = 0;
    while (placed < count && guard++ < count * 12) {
      const a = rand() * Math.PI * 2;
      const r = PLAZA_RADIUS + Math.sqrt(rand()) * (BEACH_START - PLAZA_RADIUS);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      // Manchas: más denso en praderas, casi nada entre ellas.
      if (patch(x, z, 0.045, 1.7) < 0.42 + rand() * 0.25) continue;
      if (!canGrow(x, z)) continue;
      const y = heightAt(x, z);
      const s = 0.7 + rand() * 0.75;
      o.position.set(x, y - 0.05, z);
      o.rotation.set(0, rand() * Math.PI * 2, 0);
      o.scale.set(s * (0.9 + rand() * 0.3), s, s * (0.9 + rand() * 0.3));
      o.updateMatrix();
      mesh.setMatrixAt(placed, o.matrix);
      // Pasto dorado en ciertas zonas y más arriba en las colinas (estilo otoñal).
      const gold = patch(x, z, 0.02, 4.2) + (y > 3 ? 0.25 : 0) > 0.72;
      const palette = gold ? GOLDS : GREENS;
      c.copy(palette[Math.floor(rand() * palette.length)]!).multiplyScalar(0.92 + rand() * 0.16);
      mesh.setColorAt(placed, c);
      placed++;
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [count]);

  useFrame((state) => {
    uniforms.uTime.value = state.clock.elapsedTime;
    uniforms.uCar.value.copy(carState.position);
  });

  return <instancedMesh key={count} ref={ref} args={[geo, mat, count]} frustumCulled={false} receiveShadow />;
}
