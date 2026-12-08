"use client";

import { Suspense, useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import {
  AdditiveBlending,
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Mesh,
  InstancedMesh,
  LineSegments,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  DoubleSide,
  Shape,
  ShapeGeometry,
  Vector3,
} from "three";
import { carState } from "@/lib/carState";
import { envState } from "@/lib/environment";
import { heightAt } from "@/lib/terrain";
import { TOKENS } from "@/lib/tokens";
import { LOOKOUT, RALLY, TRAIL, isOnRoad, zoneById, type ZoneId } from "@/lib/world";
import { LOOKOUT_HEIGHT } from "@/lib/terrain";
import { cameraControl } from "@/lib/cameraControl";
import { computeRoute, densify, routeState } from "@/lib/route";
import { gameAudio } from "@/lib/audio";
import { useGame, type Quality } from "@/store/useGame";
import { useWorld } from "@/store/useWorld";
import { MISSION, useProgress } from "@/store/useProgress";
import { detectTricks, useStunt } from "@/store/useStunt";
import { tourZone, useTour } from "@/store/useTour";
import { useSettings } from "@/lib/settings";
import TourDriver from "./Tour";
import Rally from "./Rally";
import { rallyTarget, useRally } from "@/store/useRally";
import { emitParticles } from "./fx/Particles";
import { skidDebug } from "@/lib/fxState";
import { FONT } from "./Props";

// ── Flecha de la misión ─────────────────────────────────────────

/** Siguiente zona de la misión (o null si ya terminó / está oculta). */
export function missionTarget() {
  const t = tourZone();
  if (t) return t;
  const p = useProgress.getState();
  if (p.missionDismissed) return null;
  return MISSION.find((m) => !p.visited.includes(m.zone)) ?? null;
}

const RALLY_COLOR = "#ffb020";
const GPS_COLOR = "#3fa9ff";

interface NavTarget {
  x: number;
  z: number;
  color: string;
  /** Zona de destino (por carretera) o null si es un punto de control del rally. */
  zone: ZoneId | null;
  /** Rally: puntos a seguir en línea recta (campo a través). */
  direct: [number, number][] | null;
}

/** A dónde apuntan la flecha y el GPS: punto de control del rally o siguiente zona de la misión. */
function navTarget(): NavTarget | null {
  const r = rallyTarget();
  if (r) {
    const cps = RALLY.checkpoints;
    const last = cps.length - 1;
    let direct: [number, number][];
    if (r.index === last) {
      // Subida al mirador: seguir el camino de tierra desde el tramo más cercano.
      const p = carState.position;
      let best = 0;
      TRAIL.points.forEach((q, i) => {
        if (Math.hypot(q[0] - p.x, q[1] - p.z) < Math.hypot(TRAIL.points[best]![0] - p.x, TRAIL.points[best]![1] - p.z)) best = i;
      });
      direct = TRAIL.points.slice(Math.min(best + 1, TRAIL.points.length - 1));
    } else if (r.index === last - 1) direct = [...TRAIL.points];
    else direct = [r.position, cps[r.index + 1]!];
    return { x: r.position[0], z: r.position[1], color: RALLY_COLOR, zone: null, direct };
  }
  const t = missionTarget();
  if (!t) return null;
  const zone = zoneById(t.zone);
  return { x: zone.position[0], z: zone.position[1], color: zone.color, zone: t.zone, direct: null };
}

function MissionArrow() {
  const group = useRef<Group>(null);
  const arrow = useRef<Group>(null);
  const mat = useMemo(() => new MeshBasicMaterial({ color: "#ffffff", toneMapped: false, transparent: true, opacity: 0.9, side: DoubleSide, depthWrite: false }), []);
  // Chevrón plano (como el de un GPS), tendido en horizontal.
  const geo = useMemo(() => {
    const sh = new Shape();
    sh.moveTo(0, 0.75);
    sh.lineTo(0.6, -0.35);
    sh.lineTo(0, -0.05);
    sh.lineTo(-0.6, -0.35);
    sh.closePath();
    // rotateX(+90°): la punta (+Y de la forma) queda hacia +Z, que es "hacia el objetivo".
    return new ShapeGeometry(sh).rotateX(Math.PI / 2);
  }, []);

  useFrame((state) => {
    const g = group.current;
    if (!g) return;
    const target = navTarget();
    const game = useGame.getState();
    const visible = !!target && (target.zone === null || game.currentZone !== target.zone) && !carState.destroyed && game.phase === "playing";
    g.visible = visible;
    if (!visible || !target) return;
    const p = carState.position;
    const t = state.clock.elapsedTime;
    // Por encima de la carga del techo.
    g.position.set(p.x, p.y + 2.75 + Math.sin(t * 3) * 0.08, p.z);
    // En la subida al mirador apunta al siguiente tramo del camino.
    const aim = target.direct?.[0] ?? [target.x, target.z];
    g.rotation.y = Math.atan2(aim[0] - p.x, aim[1] - p.z);
    mat.color.set(target.color);
    if (arrow.current) arrow.current.position.z = 0.4 + Math.sin(t * 5) * 0.15;
  });

  return (
    <group ref={group} scale={0.8}>
      <group ref={arrow}>
        <mesh geometry={geo} material={mat} renderOrder={3} />
      </group>
    </group>
  );
}

// ── Ruta GPS sobre el suelo (tipo GTA) ──────────────────────────

const ROUTE_MAX_PTS = 220;
const ROUTE_STEP = 2;
const ROUTE_WIDTH = 1.3;

const routeVert = /* glsl */ `
  attribute float aDist;
  attribute float aSide;
  varying float vDist;
  varying float vSide;
  void main() {
    vDist = aDist;
    vSide = aSide;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const routeFrag = /* glsl */ `
  uniform float uTime;
  uniform float uLen;
  uniform vec3 uColor;
  varying float vDist;
  varying float vSide;
  void main() {
    float s = abs(vSide);
    // Chevrones que avanzan hacia el objetivo.
    float c = fract((vDist + s * 1.1 - uTime * 7.0) / 2.6);
    float chevron = smoothstep(0.0, 0.08, c) * (1.0 - smoothstep(0.38, 0.46, c));
    float edge = 1.0 - smoothstep(0.75, 1.0, s);
    float fade = smoothstep(2.5, 7.0, vDist) * (1.0 - smoothstep(uLen - 8.0, uLen, vDist));
    float a = (0.22 + 0.6 * chevron) * edge * fade;
    if (a < 0.01) discard;
    gl_FragColor = vec4(uColor * (1.0 + chevron * 0.8), a);
  }
`;

/** Línea de ruta animada hacia el siguiente objetivo, pegada al relieve. */
function GpsRoute() {
  const mesh = useRef<Mesh>(null);
  const acc = useRef(1);
  const { geo, mat } = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(ROUTE_MAX_PTS * 2 * 3), 3));
    g.setAttribute("aDist", new BufferAttribute(new Float32Array(ROUTE_MAX_PTS * 2), 1));
    const side = new Float32Array(ROUTE_MAX_PTS * 2);
    for (let i = 0; i < ROUTE_MAX_PTS; i++) {
      side[i * 2] = -1;
      side[i * 2 + 1] = 1;
    }
    g.setAttribute("aSide", new BufferAttribute(side, 1));
    const idx: number[] = [];
    for (let i = 0; i < ROUTE_MAX_PTS - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    g.setIndex(idx);
    g.setDrawRange(0, 0);
    const m = new ShaderMaterial({
      vertexShader: routeVert,
      fragmentShader: routeFrag,
      uniforms: { uTime: { value: 0 }, uLen: { value: 1 }, uColor: { value: new Color("#3fa9ff") } },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    });
    return { geo: g, mat: m };
  }, []);

  useFrame((state, rawDt) => {
    const m = mesh.current;
    if (!m) return;
    mat.uniforms.uTime!.value = state.clock.elapsedTime;
    const target = navTarget();
    const game = useGame.getState();
    const p = carState.position;
    const near = !target ? true : target.direct ? false : Math.hypot(target.x - p.x, target.z - p.z) < 30;
    const active = !!target && !near && (target.zone === null || game.currentZone !== target.zone) && !carState.destroyed && game.phase === "playing";
    m.visible = active;
    routeState.active = active;
    if (!active || !target) return;
    // Recalcular unas 4 veces por segundo.
    acc.current += rawDt;
    if (acc.current < 0.25) return;
    acc.current = 0;
    mat.uniforms.uColor!.value.set(target.direct ? RALLY_COLOR : GPS_COLOR);
    routeState.color = target.direct ? RALLY_COLOR : GPS_COLOR;
    const path: [number, number][] = target.direct ? [[p.x, p.z], ...target.direct] : computeRoute(p.x, p.z, zoneById(target.zone!));
    const pts = densify(path, ROUTE_STEP, (ROUTE_MAX_PTS - 1) * ROUTE_STEP);
    routeState.points = pts;
    const pos = geo.getAttribute("position") as BufferAttribute;
    const dist = geo.getAttribute("aDist") as BufferAttribute;
    let d = 0;
    const n = Math.min(pts.length, ROUTE_MAX_PTS);
    for (let i = 0; i < n; i++) {
      const [x, z] = pts[i]!;
      const prev = pts[Math.max(0, i - 1)]!;
      const next = pts[Math.min(n - 1, i + 1)]!;
      if (i > 0) d += Math.hypot(x - prev[0], z - prev[1]);
      let tx = next[0] - prev[0];
      let tz = next[1] - prev[1];
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      const nx = -tz * (ROUTE_WIDTH / 2);
      const nz = tx * (ROUTE_WIDTH / 2);
      const lx = x + nx, lz = z + nz, rx = x - nx, rz = z - nz;
      pos.setXYZ(i * 2, lx, heightAt(lx, lz) + 0.14, lz);
      pos.setXYZ(i * 2 + 1, rx, heightAt(rx, rz) + 0.14, rz);
      dist.setX(i * 2, d);
      dist.setX(i * 2 + 1, d);
    }
    pos.needsUpdate = true;
    dist.needsUpdate = true;
    geo.setDrawRange(0, Math.max(0, n - 1) * 6);
    geo.computeBoundingSphere();
    mat.uniforms.uLen!.value = d;
  });

  return <mesh ref={mesh} geometry={geo} material={mat} frustumCulled={false} renderOrder={2} />;
}

// ── Coleccionables </> ──────────────────────────────────────────

const beamMat = new MeshBasicMaterial({ color: "#18e0c8", transparent: true, opacity: 0.14, blending: AdditiveBlending, depthWrite: false, toneMapped: false });

function Token({ index, position }: { index: number; position: [number, number, number] }) {
  const spin = useRef<Group>(null);
  const collected = useProgress((s) => s.tokens.includes(index));

  useFrame((state) => {
    if (collected || !spin.current) return;
    const t = state.clock.elapsedTime + index;
    spin.current.rotation.y = t * 1.6;
    spin.current.position.y = Math.sin(t * 2) * 0.25;
    // Recoger al pasar cerca (también en el aire).
    const p = carState.position;
    const d = Math.hypot(p.x - position[0], p.y + 0.5 - position[1], p.z - position[2]);
    if (d < 3 && !carState.destroyed && useProgress.getState().collectToken(index)) {
      emitParticles({ kind: "fire", position: { x: position[0], y: position[1], z: position[2] }, count: 40, speedJitter: 5, velocity: { x: 0, y: 3, z: 0 }, gravity: 6, size: [0.06, 0.14], life: [0.5, 1], grow: 0.3, color: "#5ff5df" });
      gameAudio.chime(5);
    }
  });

  if (collected) return null;
  return (
    <group position={position}>
      <group ref={spin}>
        <mesh>
          <boxGeometry args={[1.5, 1.5, 0.3]} />
          <meshStandardMaterial color="#0d2b33" emissive="#18e0c8" emissiveIntensity={0.9} metalness={0.6} roughness={0.25} />
        </mesh>
        <Text font={FONT} fontSize={0.62} position={[0, 0.02, 0.17]} color="#eafffb" anchorX="center" anchorY="middle">
          {"</>"}
        </Text>
        <Text font={FONT} fontSize={0.62} position={[0, 0.02, -0.17]} rotation-y={Math.PI} color="#eafffb" anchorX="center" anchorY="middle">
          {"</>"}
        </Text>
      </group>
      {/* Columna de luz tenue para encontrarlos desde lejos */}
      <mesh material={beamMat} position={[0, 9, 0]}>
        <cylinderGeometry args={[0.35, 0.35, 18, 8, 1, true]} />
      </mesh>
    </group>
  );
}

function Tokens() {
  return (
    <Suspense fallback={null}>
      {TOKENS.map((p, i) => (
        <Token key={i} index={i} position={p} />
      ))}
    </Suspense>
  );
}

// ── Marcas de llanta ────────────────────────────────────────────

const SKID_POOL = 700;

const skidGeo = new PlaneGeometry(0.32, 1).rotateX(-Math.PI / 2);
const skidMat = new MeshBasicMaterial({ color: "#151217", transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });

export function SkidMarks() {
  const ref = useRef<InstancedMesh>(null);
  const dummy = useMemo(() => new Object3D(), []);
  const last = useRef<(Vector3 | null)[]>([null, null]);
  const cursor = useRef(0);

  // Todas las instancias empiezan ocultas.
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    for (let i = 0; i < SKID_POOL; i++) m.setMatrixAt(i, dummy.matrix);
    m.instanceMatrix.needsUpdate = true;
  }, [dummy]);

  useFrame(() => {
    const m = ref.current;
    if (!m) return;
    const speed = Math.abs(carState.speed);
    // Marcas cuando las llantas patinan: deslizando de lado, derrapando o frenando fuerte.
    const marking = carState.grounded && !carState.destroyed && (carState.slip > 2.2 || carState.drifting || (carState.braking && speed > 7));
    if (carState.drifting) skidDebug.drifting++;
    let changed = false;
    for (let w = 0; w < 2; w++) {
      const wheel = carState.rearWheels[w]!;
      if (!marking) {
        last.current[w] = null;
        continue;
      }
      const ground = new Vector3(wheel.x, wheel.y - 0.46, wheel.z);
      const prev = last.current[w];
      if (!prev) {
        last.current[w] = ground;
        continue;
      }
      const dx = ground.x - prev.x;
      const dz = ground.z - prev.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.4) continue;
      if (dist > 6) {
        last.current[w] = ground;
        continue;
      }
      dummy.position.set((ground.x + prev.x) / 2, (ground.y + prev.y) / 2 + 0.03, (ground.z + prev.z) / 2);
      dummy.rotation.set(0, Math.atan2(dx, dz), 0);
      dummy.scale.set(1, 1, dist + 0.05);
      dummy.updateMatrix();
      m.setMatrixAt(cursor.current, dummy.matrix);
      cursor.current = (cursor.current + 1) % SKID_POOL;
      skidDebug.count++;
      last.current[w] = ground;
      changed = true;
    }
    if (changed) m.instanceMatrix.needsUpdate = true;
  });

  return <instancedMesh ref={ref} args={[skidGeo, skidMat, SKID_POOL]} frustumCulled={false} renderOrder={1} />;
}

// ── Polvo y salpicaduras ────────────────────────────────────────

export function WheelFx() {
  const acc = useRef(0);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const speed = Math.abs(carState.speed);
    if (!carState.grounded || carState.destroyed || speed < 6) return;
    const p = carState.position;
    const offRoad = !isOnRoad(p.x, p.z);
    const wet = envState.rain > 0.4;
    if (!offRoad && !wet) return;
    acc.current += dt * speed * (offRoad ? 1.1 : 0.9);
    while (acc.current >= 1) {
      acc.current -= 1;
      const w = carState.rearWheels[Math.random() < 0.5 ? 0 : 1]!;
      const r = Math.hypot(p.x, p.z);
      if (offRoad) {
        const sandy = r > 140;
        emitParticles({ kind: "smoke", position: { x: w.x, y: w.y - 0.3, z: w.z }, velocity: { x: -carState.velocity.x * 0.12, y: 1.2, z: -carState.velocity.z * 0.12 }, speedJitter: 0.8, size: [0.25, 0.5], life: [0.6, 1.1], grow: 2.4, color: sandy ? "#e8d3a2" : wet ? "#6b5a45" : "#b9a27a" });
      } else {
        emitParticles({ kind: "smoke", position: { x: w.x, y: w.y - 0.3, z: w.z }, velocity: { x: -carState.velocity.x * 0.15, y: 1.6, z: -carState.velocity.z * 0.15 }, speedJitter: 1, gravity: 9, size: [0.08, 0.16], life: [0.3, 0.6], grow: 0.6, color: "#cfdbe8" });
      }
    }
  });
  return null;
}

// ── Lluvia y relámpagos ─────────────────────────────────────────

const RAIN_DROPS: Record<Quality, number> = { high: 4500, medium: 2600, low: 1200 };
const RAIN_R = 34;
const RAIN_H = 30;

export function Rain() {
  const quality = useGame((s) => s.quality);
  const camera = useThree((s) => s.camera);
  const lines = useRef<LineSegments>(null);
  const flash = useRef<AmbientLight>(null);
  const nextBolt = useRef(6);
  const boltT = useRef(-1);

  const { geometry, material } = useMemo(() => {
    const n = RAIN_DROPS[quality];
    const pos = new Float32Array(n * 6);
    const tip = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const x = (Math.random() * 2 - 1) * RAIN_R;
      const y = Math.random() * RAIN_H;
      const z = (Math.random() * 2 - 1) * RAIN_R;
      pos.set([x, y, z, x, y, z], i * 6);
      tip[i * 2 + 1] = 1;
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("aTip", new BufferAttribute(tip, 1));
    const m = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uCenter: { value: new Vector3() }, uOpacity: { value: 0 } },
      vertexShader: /* glsl */ `
        uniform float uTime; uniform vec3 uCenter;
        attribute float aTip;
        varying float vTip;
        void main() {
          float R = ${RAIN_R.toFixed(1)}; float H = ${RAIN_H.toFixed(1)};
          float x = mod(position.x - uCenter.x + R, 2.0 * R) - R + uCenter.x;
          float z = mod(position.z - uCenter.z + R, 2.0 * R) - R + uCenter.z;
          float y = mod(position.y - uTime * 26.0, H) + uCenter.y - H * 0.4;
          vec3 p = vec3(x + aTip * 0.12, y + aTip * 0.9, z + aTip * 0.05);
          vTip = aTip;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        varying float vTip;
        void main() { gl_FragColor = vec4(0.78, 0.84, 0.95, uOpacity * (0.25 + 0.75 * vTip)); }`,
    });
    return { geometry: g, material: m };
  }, [quality]);

  useEffect(() => () => {
    geometry.dispose();
    material.dispose();
  }, [geometry, material]);

  useFrame((state, dt) => {
    const r = envState.rain;
    const l = lines.current;
    if (l) {
      l.visible = r > 0.01;
      material.uniforms.uTime!.value = state.clock.elapsedTime;
      (material.uniforms.uCenter!.value as Vector3).copy(camera.position);
      material.uniforms.uOpacity!.value = 0.42 * r;
    }

    // Relámpagos ocasionales con trueno retrasado.
    const f = flash.current;
    if (!f) return;
    if (r > 0.6) {
      nextBolt.current -= dt;
      if (nextBolt.current <= 0) {
        nextBolt.current = 7 + Math.random() * 10;
        boltT.current = 0;
        const delay = 400 + Math.random() * 1400;
        window.setTimeout(() => gameAudio.thunder(delay / 2000), delay);
      }
    }
    if (boltT.current >= 0) {
      boltT.current += dt;
      const t = boltT.current;
      // Doble destello: fuerte, apagón breve, segundo destello.
      const k = t < 0.08 ? 1 : t < 0.16 ? 0.1 : t < 0.26 ? 0.7 : Math.max(0, 0.7 - (t - 0.26) * 3);
      f.intensity = k * (1.2 + envState.night * 2.4);
      if (t > 0.6) {
        boltT.current = -1;
        f.intensity = 0;
      }
    }
  });

  return (
    <>
      <lineSegments ref={lines} geometry={geometry} material={material} frustumCulled={false} visible={false} />
      <ambientLight ref={flash} color="#cfd8ff" intensity={0} />
    </>
  );
}

// ── Detector de logros ──────────────────────────────────────────

const _dq = new Quaternion();
const _upV = new Vector3();

function AchievementWatcher() {
  const drift = useRef(0);
  const air = useRef(0);
  const flight = useRef(0);
  const atLookout = useRef(false);
  const fallSpeed = useRef(0);
  // Rotación acumulada en el aire (radianes, ejes locales): X = mortal, Y = giro, Z = tonel.
  const airRot = useRef({ x: 0, y: 0, z: 0, prev: new Quaternion(), has: false });
  const wasDestroyed = useRef(false);
  const poll = useRef(0);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const pr = useProgress.getState();
    if (!pr.hydrated) return;
    const speed = Math.abs(carState.speed);

    drift.current = carState.grounded && carState.slip > 3 ? drift.current + dt : 0;
    if (drift.current > 1.5) pr.unlock("first-drift");
    if (speed > 27.8) pr.unlock("speed");

    const p = carState.position;
    const above = p.y - heightAt(p.x, p.z);
    air.current = !carState.grounded && above > 1.0 && !carState.destroyed ? air.current + dt : 0;
    if (air.current > 1) pr.unlock("air");

    // Saltos: al aterrizar, golpe de suspensión, polvo, temblor y aviso con el tiempo en el aire.
    // (Se mide con el reloj real, no sumando frames: funciona igual a pocos FPS.)
    if (!carState.grounded && !carState.destroyed && above > 0.9) {
      if (!flight.current) flight.current = performance.now();
      fallSpeed.current = Math.max(fallSpeed.current, -carState.velocity.y);
      // Delta de rotación de este frame en ejes del coche → vector de rotación.
      const r = airRot.current;
      if (r.has) {
        _dq.copy(r.prev).invert().multiply(carState.quaternion);
        if (_dq.w < 0) _dq.set(-_dq.x, -_dq.y, -_dq.z, -_dq.w);
        const half = Math.acos(Math.min(1, _dq.w));
        const s = Math.sin(half);
        if (s > 1e-5) {
          const k = (2 * half) / s;
          r.x += _dq.x * k;
          r.y += _dq.y * k;
          r.z += _dq.z * k;
        }
      }
      r.prev.copy(carState.quaternion);
      r.has = true;
    } else if (carState.grounded) {
      const t = flight.current ? (performance.now() - flight.current) / 1000 : 0;
      if (t > 0.35) {
        gameAudio.landing(Math.min(1, fallSpeed.current / 12));
        carState.shake = Math.max(carState.shake, Math.min(0.9, fallSpeed.current / 14));
        for (const w of carState.rearWheels) {
          emitParticles({ kind: "smoke", position: { x: w.x, y: w.y - 0.35, z: w.z }, count: 7, spread: 0.6, velocity: { x: 0, y: 1.4, z: 0 }, speedJitter: 2.2, size: [0.35, 0.6], life: [0.6, 1.1], grow: 2.6, color: "#c4ad84" });
        }
      }
      // Acrobacias: solo cuentan si cae sobre las ruedas.
      const r = airRot.current;
      const upright = _upV.set(0, 1, 0).applyQuaternion(carState.quaternion).y > 0.6;
      const tricks = t > 0.35 && upright ? detectTricks((r.y * 180) / Math.PI, (r.x * 180) / Math.PI, (r.z * 180) / Math.PI) : [];
      if (tricks.length) {
        useStunt.getState().jump(t, tricks);
        if (tricks.some((k) => k.points >= 540)) pr.unlock("acrobat");
        gameAudio.chime(4);
      } else if (t > 0.7) useStunt.getState().jump(t);
      flight.current = 0;
      fallSpeed.current = 0;
      r.x = r.y = r.z = 0;
      r.has = false;
    }

    if (carState.destroyed) wasDestroyed.current = true;
    else if (wasDestroyed.current) {
      wasDestroyed.current = false;
      pr.unlock("phoenix");
    }

    // Mirador: aviso, logro y cámara panorámica al llegar a la cima.
    const onTop = Math.hypot(p.x - LOOKOUT.position[0], p.z - LOOKOUT.position[1]) < LOOKOUT.radius + 1 && p.y > LOOKOUT_HEIGHT - 2 && !carState.destroyed;
    if (onTop && !atLookout.current) {
      // (En el rally, la meta ya muestra su propio resultado.)
      if (useRally.getState().stage === "idle") useStunt.getState().banner({ title: "🏔️ ¡Llegaste al mirador!", subtitle: `${Math.round(LOOKOUT_HEIGHT)} m · Toda la isla a tus pies`, note: "Gira la cámara para ver la vista" });
      pr.unlock("lookout");
      gameAudio.chime(5);
      cameraControl.zoom = 1.75;
      cameraControl.pitchOffset = 0.22;
      cameraControl.lastInput = performance.now();
    }
    atLookout.current = onTop;

    if (envState.night > 0.8 && speed > 5) pr.unlock("night-owl");
    if (envState.rain > 0.8 && speed > 5) pr.unlock("storm");

    poll.current += dt;
    if (poll.current > 0.5) {
      poll.current = 0;
      const w = useWorld.getState();
      if (w.brokenTrees.size >= 10) pr.unlock("lumberjack");
      if (w.explodedBarrels.size >= 5) pr.unlock("pyro");
      if (w.discoveredSkills.size >= 10) pr.unlock("curious");
    }
  });
  return null;
}

/** Todo lo "divertido": va fuera de <Physics>. */
export default function Fun() {
  // Flechas de guía (sobre el coche y en el suelo): opcionales en Ajustes. El recorrido guiado y el
  // rally las muestran siempre porque las necesitan.
  const guides = useSettings((s) => s.guides);
  const touring = useTour((s) => s.active);
  const rally = useRally((s) => s.stage !== "idle");
  const show = guides || touring || rally;
  return (
    <>
      {show && <MissionArrow />}
      {show && <GpsRoute />}
      <TourDriver />
      <Rally />
      <Tokens />
      <SkidMarks />
      <WheelFx />
      <Rain />
      <AchievementWatcher />
    </>
  );
}
