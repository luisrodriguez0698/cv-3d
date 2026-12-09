"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  CuboidCollider,
  RigidBody,
  useAfterPhysicsStep,
  useBeforePhysicsStep,
  useRapier,
  type RapierRigidBody,
} from "@react-three/rapier";
import { AdditiveBlending, BufferAttribute, Color, CylinderGeometry, Curve, Euler, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PointLight, Quaternion, SpotLight, TubeGeometry, Vector3 } from "three";
import { glowTexture } from "@/lib/canvasTexture";
import { envState } from "@/lib/environment";
import { UNDERGLOW_COLORS } from "@/lib/vehicle";
import { applyCarColors, CABIN_Z, CarBody, DIFF_Y, GLASS_DAMAGE, WHEEL_Z, PAINT_COLOR, PARTS, Wheel, WHEEL_RADIUS, mudUniforms, useCarMaterials, type DentRefs, type GlassRefs, type PartName, type PartRefs, type Region } from "./CarModel";
import Wipers from "./Wipers";
import { rumble } from "@/lib/gamepad";
import CarInterior from "./CarInterior";
import { emitParticles } from "../fx/Particles";
import { explode } from "../fx/explode";
import { externalHit, tunnelState } from "@/lib/fxState";
import { remoteByHandle, resolveContact } from "@/lib/carHits";
import { ARENA, ARENA_HALF, arenaIceAt, arenaMudAt, arenaOutsideRails, arenaRoadDistance, arenaTrackDistance } from "@/lib/arena";
import { setGhostLook } from "@/lib/ghostLook";
import { cameraControl, recenterCamera } from "@/lib/cameraControl";
import { gameAudio } from "@/lib/audio";
import { engineReady } from "@/lib/vehicle";
import { carState, MAX_HEALTH } from "@/lib/carState";
import { autopilot, input, parking, sampleInput } from "@/lib/input";
import { GEAR_FORCE, IDLE, LOW_RANGE, MAX_GEAR, clutchRpm, drivetrain, gearLabel, setGear, torqueAt, wheelRpm } from "@/lib/drivetrain";
import { useGame } from "@/store/useGame";
import { useWorld } from "@/store/useWorld";
import { useMP } from "@/lib/multiplayer";
import { RACE_TUNING, VEHICLES } from "@/lib/garage";
import { useRace } from "@/lib/race";
import { useWorldMode } from "@/lib/worldMode";
import { DESERT_SPAWN, RALLY, SIERRA_SPAWN, SPAWN, ZONES, ZONE_PAD_RADIUS, isOnRoad, mudAt, spawnForZone } from "@/lib/world";
import { heightAt, waterAt } from "@/lib/terrain";
import { useRally } from "@/store/useRally";

type VehicleController = ReturnType<ReturnType<typeof useRapier>["world"]["createVehicleController"]>;

/**
 * Ajustes de todoterreno (probados en simulación con Rapier):
 * 0-100 km/h ≈ 4 s, punta ≈ 108 km/h, sube pendientes de 35°, balanceo en curva ≈ 2°,
 * 30 cm más alto que un coche normal y no vuelca sobre baches.
 */
const TUNING_BASE = {
  chassisMass: 150,
  /** Fuerza total del motor (4x4: 40% delante, 60% detrás). */
  engineForce: 1750,
  reverseForce: 900,
  brakeForce: 6,
  /** Freno de mano: bloquea las ruedas traseras. */
  handbrakeForce: 8,
  /** Resistencia del lodo (N) en el centro de un lodazal. */
  mudDrag: 950,
  rollingBrake: 0.25,
  maxSpeed: 30, // m/s
  maxReverse: 9,
  maxSteer: 0.55,
  steerSpeed: 10,
  // Suspensión de todoterreno: alta, blanda y con mucho recorrido (las ruedas siguen el terreno).
  suspensionRest: 0.55,
  suspensionStiffness: 40,
  suspensionCompression: 3.4,
  suspensionRelaxation: 4.4,
  maxTravel: 0.45,
  frictionSlip: 3.6,
  driftFrictionSlip: 1.5,
  driftSideStiffness: 0.55,
  downforce: 0.25,
  /** Acrobacias en el aire (rad/s): 360° en ≈1.1 s, mortal en ≈1.6 s. */
  airSpinRate: 5.6,
  airFlipRate: 4.0,
  /** Barra estabilizadora: corrige el balanceo (ángulo y velocidad) para que no vuelque. */
  antiRollAngle: 260,
  antiRollDamping: 40,
};

/** Ajustes activos: los de la 4x4 clásica más los del vehículo elegido en el garaje. */
const TUNING = { ...TUNING_BASE };

/** Fuerza útil (N) en el lodo según la tracción. */
const MUD_TRACTION = { "2H": 520, "4H": 1500, "4L": 2600 } as const;

/** Daños: cambio brusco de velocidad (m/s en un paso) a partir del cual cuenta como choque. */
const DAMAGE = {
  threshold: 5,
  perMs: 2.2,
  respawnDelay: 4,
};

/**
 * Conexiones de las ruedas en el espacio del chasis: 0-1 delanteras, 2-3 traseras.
 * Van por encima de la base de la carrocería: así las llantas quedan metidas en las salpicaderas
 * (con la suspensión cargada, el centro de la rueda queda ~0.15 m por debajo de la base).
 */
/** Fuera del camino (mundo de carreras): velocidad tope (m/s, ≈36 km/h) y qué tan rápido frena hasta ella (s). */
const OFFROAD_MAX = 10;
const OFFROAD_TAU = 0.45;
/** Protección al reaparecer: sin choques con otros jugadores durante este tiempo (ms). */
const SPAWN_GHOST_MS = 3000;
const WHEEL_Y = 0.28;
/** Llantas justo por fuera del núcleo de la carrocería, dentro de sus pasos de rueda. */
const WHEEL_X = 0.96;
const WHEELS: [number, number, number][] = [
  [-WHEEL_X, WHEEL_Y, WHEEL_Z.front],
  [WHEEL_X, WHEEL_Y, WHEEL_Z.front],
  [-WHEEL_X, WHEEL_Y, WHEEL_Z.rear],
  [WHEEL_X, WHEEL_Y, WHEEL_Z.rear],
];

const ENGINE_LOCAL = new Vector3(0, 0.75, 1.3);
/** Tras este tiempo volcado y parado, el coche se endereza solo. */
const AUTO_FLIP_DELAY = 3.5;
/** Hielo: cuánto agarre se pierde (de frente: acelerar y frenar; de lado: curvas). */
const ICE_GRIP_LOSS = 0.72;
const ICE_SIDE_LOSS = 0.6;
const ICE_TRACTION_LOSS = 0.5;
const ICE_BRAKE_LOSS = 0.88;
/**
 * Control en el aire al estilo GTA (rad/s): A/D ladean y W/S (o el stick) inclinan. Solo cuenta lo
 * que se pulsa ya en el aire: si vienes acelerando desde la rampa, el coche no se clava de morro.
 */
const AIR_ROLL_RATE = 2.6;
const AIR_PITCH_RATE = 2.2;
/** Volcado y parado: A/D lo hacen rodar para levantarse (par en N·m, el chasis pesa 150 kg). */
const SELF_RIGHT_TORQUE = 5200;
/** Fuera de la pista (mundo de carreras): a esta distancia del camino empieza la cuenta para reaparecer. */
const OUT_FAR = 45;
const OUT_SECONDS = 3;
/** Tan lejos (o fuera del mapa) se reaparece casi de inmediato. */
const OUT_VERY_FAR = 110;
const CHARRED = new Color("#2a2326");

/**
 * Suspensión visual: la carrocería "flota" sobre las ruedas con un muelle amortiguado que
 * reacciona a la inercia (se hunde al aterrizar y rebota, cabecea al frenar, se inclina en curvas).
 */
const BODY_SPRING = { k: 170, c: 9, heave: 0.009, pitch: 0.006, roll: 0.007 };

// Amortiguadores con resorte (coilovers): geometría de altura 1, se estiran según la rueda.
class Helix extends Curve<Vector3> {
  constructor() {
    super();
  }
  getPoint(t: number, target = new Vector3()) {
    const a = t * 7 * Math.PI * 2;
    return target.set(Math.cos(a) * 0.075, t - 0.5, Math.sin(a) * 0.075);
  }
}
const springGeo = new TubeGeometry(new Helix(), 90, 0.016, 5);
const damperGeo = new CylinderGeometry(0.04, 0.04, 1, 8);
const springMat = new MeshStandardMaterial({ color: "#ffc21a", roughness: 0.35, metalness: 0.5 });
const damperMat = new MeshStandardMaterial({ color: "#2b2a31", roughness: 0.4, metalness: 0.7 });
const armGeo = new CylinderGeometry(0.035, 0.035, 1, 6);
const armMat = new MeshStandardMaterial({ color: "#3a3842", roughness: 0.45, metalness: 0.7 });
/** Flechas (palieres) del diferencial a cada rueda. */
const shaftGeo = new CylinderGeometry(0.032, 0.032, 1, 6);
/** Puntos de la suspensión (lado +X; se reflejan para el otro lado). */
const SUSP = {
  shockTop: [0.6, 0.12], // [x, y] bajo la carrocería (por dentro de la llanta)
  armPivot: [0.32, -0.1, 0.3], // [x, y, ±z] bajo el chasis (brazo en "A")
  hubInset: 0.22, // del centro de la llanta hacia dentro
};
const _Y = new Vector3(0, 1, 0);
const _sa = new Vector3();
const _sb = new Vector3();
const _sd = new Vector3();

/** Coloca una pieza de altura 1 (eje Y) entre dos puntos. */
function stretchBetween(o: Object3D, a: Vector3, b: Vector3) {
  _sd.subVectors(b, a);
  const len = Math.max(0.01, _sd.length());
  o.position.addVectors(a, b).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(_Y, _sd.divideScalar(len));
  o.scale.set(1, len, 1);
}

const _q = new Quaternion();
const _qInv = new Quaternion();
const _up = new Vector3();
const _fwd = new Vector3();
const _right = new Vector3();
const _axis = new Vector3();
const _dv = new Vector3();
const _p = new Vector3();
const _p2 = new Vector3();
const _euler = new Euler();
const _acc = new Vector3();

function yawQuat(yaw: number) {
  return new Quaternion().setFromEuler(_euler.set(0, yaw, 0));
}

/** Hunde los vértices de una malla alrededor de un punto (en coordenadas del coche). */
function dentMesh(mesh: Mesh, chassis: Group, hitCar: Vector3, inward: Vector3, strength: number, radius: number) {
  const pos = mesh.geometry.getAttribute("position") as BufferAttribute | undefined;
  if (!pos) return;
  const ud = mesh.geometry.userData as { orig?: Float32Array };
  if (!ud.orig) ud.orig = Float32Array.from(pos.array as Float32Array);
  const orig = ud.orig;

  // Punto de impacto en el espacio local de la malla (la jerarquía no tiene rotaciones).
  _p.copy(hitCar);
  chassis.localToWorld(_p);
  mesh.worldToLocal(_p);

  let changed = false;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const d = Math.hypot(x - _p.x, y - _p.y, z - _p.z);
    if (d >= radius) continue;
    const f = (1 - d / radius) ** 2;
    const noise = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    let nx = x + inward.x * strength * f + noise * 0.03 * f;
    let ny = y + inward.y * strength * f - Math.abs(noise) * 0.04 * f;
    let nz = z + inward.z * strength * f + noise * 0.03 * f;
    // Límite de deformación respecto a la forma original.
    const ox = orig[i * 3]!;
    const oy = orig[i * 3 + 1]!;
    const oz = orig[i * 3 + 2]!;
    const disp = Math.hypot(nx - ox, ny - oy, nz - oz);
    const MAX = 0.5;
    if (disp > MAX) {
      const k = MAX / disp;
      nx = ox + (nx - ox) * k;
      ny = oy + (ny - oy) * k;
      nz = oz + (nz - oz) * k;
    }
    pos.setXYZ(i, nx, ny, nz);
    changed = true;
  }
  if (changed) {
    pos.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  }
}

function restoreMesh(mesh: Mesh) {
  const pos = mesh.geometry.getAttribute("position") as BufferAttribute | undefined;
  const orig = (mesh.geometry.userData as { orig?: Float32Array }).orig;
  if (!pos || !orig) return;
  (pos.array as Float32Array).set(orig);
  pos.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
}

export default function Car() {
  const { world, rapier } = useRapier();
  const body = useRef<RapierRigidBody>(null);
  const chassis = useRef<Group>(null);
  const wheelRefs = useRef<(Group | null)[]>([]);
  const controller = useRef<VehicleController | null>(null);
  const steer = useRef(0);
  const upsideTimer = useRef(0);
  const airTime = useRef(0);
  /** En el aire, cada eje cuenta solo después de soltarlo una vez (ver AIR_ROLL_RATE). */
  const airArm = useRef({ steer: false, pitch: false });
  const outTimer = useRef(0);
  const outShown = useRef(0);
  const hudTick = useRef(0);
  /** Aviso de "quita el freno de mano" si se acelera con él puesto. */
  const parkHint = useRef({ t: 0, shown: false });
  const spots = useRef<(SpotLight | null)[]>([]);
  const tailLights = useRef<(PointLight | null)[]>([]);
  const brakeGlows = useRef<(Mesh | null)[]>([]);
  /** Halos de las direccionales: [del. izq., del. der., tras. izq., tras. der.] (izq. = lado +X). */
  const blinkGlows = useRef<(Mesh | null)[]>([]);
  const bodyRef = useRef<Group>(null);
  const shocks = useRef<(Group | null)[]>([]);
  const arms = useRef<(Mesh | null)[]>([]);
  const susp = useRef({ prevV: new Vector3(), acc: new Vector3(), h: 0, hv: 0, p: 0, pv: 0, r: 0, rv: 0 });
  const blink = useRef({ side: 0, turned: 0, prevYaw: 0, phase: 0, on: false, active: false });
  const shafts = useRef<(Mesh | null)[]>([]);
  const underLight = useRef<PointLight>(null);
  const underGlow = useRef<Mesh>(null);
  const underStrip = useRef<Mesh>(null);
  const glowTex = useMemo(() => glowTexture(), []);
  // Objetivos de los faros: puntos delante del coche (hijos del chasis).
  const spotTargets = useMemo(() => [new Object3D(), new Object3D()], []);
  const m = useCarMaterials();
  const baseCfg = useMP((s) => s.car);
  // En carrera se corre con el vehículo elegido en el lobby (con los colores del garaje) y ajustes equilibrados.
  const raceCar = useRace((s) => s.raceCar);
  const quality = useGame((s) => s.quality);
  const cfg = useMemo(() => (raceCar ? { ...baseCfg, type: raceCar } : baseCfg), [baseCfg, raceCar]);
  // Manejo y colores del vehículo elegido en el garaje.
  useEffect(() => {
    Object.assign(TUNING, TUNING_BASE, raceCar ? RACE_TUNING[cfg.type] : VEHICLES[cfg.type].tuning);
    applyCarColors(m, cfg);
    const c = controller.current;
    if (c)
      for (let i = 0; i < 4; i++) {
        c.setWheelSuspensionStiffness(i, TUNING.suspensionStiffness);
        c.setWheelMaxSuspensionTravel(i, TUNING.maxTravel);
        c.setWheelFrictionSlip(i, TUNING.frictionSlip);
      }
  }, [cfg, m, raceCar]);
  // Pintura elegida en el panel de la sala (también la ven los demás jugadores).
  useEffect(() => {
    const apply = (c: string) => m.paint.color.set(c || PAINT_COLOR);
    apply(useMP.getState().color);
    return useMP.subscribe((s, prev) => {
      if (s.color !== prev.color) apply(s.color);
    });
  }, [m]);
  const addDebris = useWorld((s) => s.addDebris);

  // Estado de daños (mutable, fuera de React).
  const parts = useMemo<PartRefs>(() => ({}), []);
  const dents = useMemo<DentRefs>(() => [], []);
  const glass = useMemo<GlassRefs>(() => ({ front: [], rear: [], left: [], right: [] }), []);
  // Al cambiar de vehículo se monta otra carrocería: se olvidan las piezas y cristales de la anterior
  // (en el render, antes de que la nueva registre los suyos).
  useMemo(() => {
    dents.length = 0;
    for (const r of Object.keys(glass) as Region[]) glass[r].length = 0;
    for (const k of Object.keys(parts) as PartName[]) delete parts[k];
  }, [cfg.type]); // eslint-disable-line react-hooks/exhaustive-deps
  const damage = useRef({
    region: { front: 0, rear: 0, left: 0, right: 0 } as Record<Region, number>,
    broken: new Set<PartName>(),
    prevVel: new Vector3(),
    pending: null as Vector3 | null,
    skip: 3,
    destroyedAt: 0,
  });

  // Crear el controlador de vehículo de Rapier sobre el chasis.
  useEffect(() => {
    const b = body.current;
    if (!b) return;
    const c = world.createVehicleController(b);
    c.setIndexForwardAxis = 2; // el coche avanza hacia +Z
    WHEELS.forEach((w, i) => {
      c.addWheel({ x: w[0], y: w[1], z: w[2] }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, TUNING.suspensionRest, WHEEL_RADIUS);
      c.setWheelSuspensionStiffness(i, TUNING.suspensionStiffness);
      c.setWheelSuspensionCompression(i, TUNING.suspensionCompression);
      c.setWheelSuspensionRelaxation(i, TUNING.suspensionRelaxation);
      c.setWheelMaxSuspensionTravel(i, TUNING.maxTravel);
      c.setWheelMaxSuspensionForce(i, 100000);
      c.setWheelFrictionSlip(i, TUNING.frictionSlip);
      c.setWheelSideFrictionStiffness(i, 1);
    });
    controller.current = c;
    return () => {
      controller.current = null;
      world.removeVehicleController(c);
    };
  }, [world]);

  // ── Daños ──────────────────────────────────────────────────

  const repair = () => {
    const d = damage.current;
    carState.dirt = 0; // el taller también lava la camioneta
    for (const mesh of dents) restoreMesh(mesh);
    for (const name of Object.keys(PARTS) as PartName[]) {
      const p = parts[name];
      if (p) p.visible = true;
    }
    d.broken.clear();
    d.region = { front: 0, rear: 0, left: 0, right: 0 };
    m.paint.color.set(useMP.getState().color || PAINT_COLOR);
    for (const panes of Object.values(glass))
      for (const pane of panes) {
        pane.visible = true;
        pane.material = m.glass;
        pane.userData.state = 0;
      }
    carState.glassBroken = 0;
    m.headlight.emissiveIntensity = 4;
    carState.health = MAX_HEALTH;
    carState.destroyed = false;
    useGame.getState().setHealth(MAX_HEALTH, false);
  };

  const breakPart = (name: PartName, pushDir: Vector3, extra = 0) => {
    const obj = parts[name];
    const b = body.current;
    const d = damage.current;
    if (!obj || !b || d.broken.has(name)) return;
    d.broken.add(name);
    obj.getWorldPosition(_p2);

    if (!PARTS[name].detach) {
      // Luces: se rompen en chispas de cristal.
      obj.visible = false;
      emitParticles({ kind: "fire", position: _p2, count: 10, speedJitter: 2.5, velocity: { x: 0, y: 2, z: 0 }, gravity: 9, size: [0.04, 0.09], life: [0.3, 0.6], grow: 0.2, color: name.startsWith("head") ? "#e8f4ff" : "#ff4a5a" });
      return;
    }

    const clone = obj.clone(true);
    clone.position.set(0, 0, 0);
    clone.rotation.set(0, 0, 0);
    clone.visible = true;
    const wq = obj.getWorldQuaternion(new Quaternion());
    obj.visible = false;
    const v = b.linvel();
    const push = 3 + extra;
    addDebris({
      object: clone,
      position: [_p2.x, _p2.y, _p2.z],
      quaternion: [wq.x, wq.y, wq.z, wq.w],
      linvel: [v.x * 0.8 + pushDir.x * push + (Math.random() - 0.5) * 2, v.y + 3 + Math.random() * 3 + extra * 0.5, v.z * 0.8 + pushDir.z * push + (Math.random() - 0.5) * 2],
      angvel: [(Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10],
      mass: PARTS[name].mass,
      ttl: 40,
      collider: "cuboid",
    });
  };

  /**
   * Cristales de una zona: 1 = se estrellan, 2 = se rompen en pedazos. El más cercano al golpe
   * recibe el nivel completo; el resto de la zona, uno menos.
   */
  const updateGlassBroken = () => {
    let total = 0;
    let broken = 0;
    for (const panes of Object.values(glass))
      for (const pane of panes) {
        total++;
        if (pane.userData.state === 2) broken++;
      }
    carState.glassBroken = total ? broken / total : 0;
  };

  const damageGlass = (region: Region, level: 1 | 2, hit: Vector3 | null, silent = false) => {
    const panes = glass[region];
    if (!panes.length) return;
    let nearest = panes[0]!;
    if (hit) for (const p of panes) if (p.position.distanceToSquared(hit) < nearest.position.distanceToSquared(hit)) nearest = p;
    let cracked = false;
    let shattered = false;
    for (const pane of panes) {
      const want = !hit || pane === nearest ? level : level - 1;
      const cur = (pane.userData.state as number | undefined) ?? 0;
      if (want <= cur) continue;
      pane.userData.state = want;
      if (want === 1) {
        pane.material = m.glassCracked;
        cracked = true;
      } else {
        pane.visible = false;
        shattered = true;
        pane.getWorldPosition(_p2);
        emitParticles({ kind: "fire", position: _p2, count: 16, speedJitter: 2.6, velocity: { x: 0, y: 1.5, z: 0 }, gravity: 11, size: [0.03, 0.07], life: [0.4, 0.9], grow: 0, color: "#d6ecff" });
      }
    }
    if (!silent && (cracked || shattered)) gameAudio.glass(shattered);
    updateGlassBroken();
  };

  const destroy = (pushDir: Vector3) => {
    const b = body.current;
    const d = damage.current;
    if (!b || carState.destroyed) return;
    carState.destroyed = true;
    carState.health = 0;
    d.destroyedAt = performance.now();
    carState.shake = 1.2;
    useGame.getState().setHealth(0, true);

    // Explosión: fuego, humo negro, empuje radial a todo lo cercano y todas las piezas fuera.
    explode(world, carState.engine, { radius: 11, force: 12, ignoreHandle: b.handle });
    (Object.keys(PARTS) as PartName[]).forEach((name) => breakPart(name, pushDir, 6));
    b.applyImpulse({ x: 0, y: TUNING.chassisMass * 9, z: 0 }, true);
    b.applyTorqueImpulse({ x: (Math.random() - 0.5) * 300, y: (Math.random() - 0.5) * 200, z: (Math.random() - 0.5) * 300 }, true);

    m.paint.color.copy(CHARRED);
    for (const region of Object.keys(glass) as Region[]) damageGlass(region, 2, null, true);
    gameAudio.glass(true);
    m.headlight.emissiveIntensity = 0;
  };

  /** Aplica un choque. `towardObstacle`: dirección del obstáculo en coordenadas del coche. */
  const applyImpact = (towardObstacle: Vector3, amount: number) => {
    const g = chassis.current;
    if (!g || carState.destroyed) return;
    const d = damage.current;
    const n = towardObstacle;

    // Región golpeada (+Z delante, -X lado "L").
    const region: Region = Math.abs(n.z) >= Math.abs(n.x) * 0.8 ? (n.z > 0 ? "front" : "rear") : n.x < 0 ? "left" : "right";
    d.region[region] += amount;

    // Punto de impacto en la superficie del coche.
    const k = 1 / Math.max(Math.abs(n.x) / 0.95, Math.abs(n.z) / 2.0, 0.001);
    const hit = new Vector3(n.x * k, 0.2 + Math.random() * 0.6, n.z * k);
    const inward = new Vector3(-n.x, -0.15, -n.z).normalize();
    const strength = Math.min(0.12 + amount * 0.012, 0.45);
    const radius = 0.8 + amount * 0.015;
    for (const mesh of dents) if (mesh.visible && mesh.parent?.visible !== false) dentMesh(mesh, g, hit, inward, strength, radius);

    // Cristales: se estrellan con el daño acumulado en la zona (o con un golpe fuerte) y luego se rompen.
    const acc = d.region[region];
    const glassLevel = acc >= GLASS_DAMAGE.shatter || amount > 28 ? 2 : acc >= GLASS_DAMAGE.crack || amount > 11 ? 1 : 0;
    if (glassLevel) damageGlass(region, glassLevel, _p.set(hit.x, 1.1, hit.z));

    // Chispas en el punto de choque.
    _p.copy(hit);
    g.localToWorld(_p);
    emitParticles({ kind: "fire", position: _p, count: Math.min(8 + Math.round(amount), 30), speedJitter: 3, velocity: { x: 0, y: 2.5, z: 0 }, gravity: 12, size: [0.04, 0.1], life: [0.25, 0.55], grow: 0.2, color: "#ffd27a" });
    if (amount > 15) emitParticles({ kind: "smoke", position: _p, count: 6, speedJitter: 1, size: [0.4, 0.7], life: [0.6, 1], color: "#d9d2c8" });

    // Piezas de esa región que superan su umbral.
    const worldDir = new Vector3(-n.x, 0, -n.z).applyQuaternion(carState.quaternion);
    for (const name of Object.keys(PARTS) as PartName[]) {
      const spec = PARTS[name];
      if (spec.region === region && d.region[region] >= spec.threshold) breakPart(name, worldDir);
    }

    carState.shake = Math.min(1, Math.max(carState.shake, amount / 30));
    carState.health = Math.max(0, carState.health - amount);
    useGame.getState().setHealth(Math.round(carState.health), false);
    if (carState.health <= 0) destroy(worldDir);
  };

  /** Altura del suelo bajo (x, z) cerca de `y`: el terreno o un puente, ignorando el propio coche. */
  const groundBelow = (x: number, y: number, z: number) => {
    const terrain = heightAt(x, z);
    const from = Math.max(y, terrain) + 1.5;
    const hit = world.castRay(new rapier.Ray({ x, y: from, z }, { x: 0, y: -1, z: 0 }), 60, true, undefined, undefined, undefined, body.current ?? undefined, (col) => !col.isSensor() && (col.parent()?.isFixed() ?? true));
    return hit ? Math.max(terrain, from - hit.timeOfImpact) : terrain;
  };

  const placeCar = (position: [number, number, number], yaw: number, roll = 0) => {
    const b = body.current;
    if (!b) return;
    b.setTranslation({ x: position[0], y: position[1], z: position[2] }, true);
    b.setRotation(roll ? new Quaternion().setFromEuler(_euler.set(0, yaw, roll, "YXZ")) : yawQuat(yaw), true);
    b.setLinvel({ x: 0, y: 0, z: 0 }, true);
    b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    steer.current = 0;
    drivetrain.gear = 1;
    drivetrain.shiftUntil = 0;
    Object.assign(susp.current, { h: 0, hv: 0, p: 0, pv: 0, r: 0, rv: 0 });
    susp.current.prevV.set(0, 0, 0);
    susp.current.acc.set(0, 0, 0);
    damage.current.skip = 3;
    damage.current.prevVel.set(0, 0, 0);
    damage.current.pending = null;
    // Reaparecer protegido: 3 s sin chocar con otros jugadores (y hasta separarse de ellos).
    carState.spawnGhostUntil = performance.now() + SPAWN_GHOST_MS;
  };

  // ── Conducción (paso fijo de física) ──────────────────────

  useBeforePhysicsStep((w) => {
    const c = controller.current;
    const b = body.current;
    if (!c || !b) return;
    const dt = w.timestep;
    const d = damage.current;

    const inp = sampleInput();
    const frozen = carState.frozen || useGame.getState().openPanel !== null || useGame.getState().intro === "playing" || useRally.getState().stage === "countdown" || useGame.getState().photoMode;
    const dead = carState.destroyed;

    const speed = c.currentVehicleSpeed();
    // Con el motor apagado (o arrancando) no hay tracción.
    const throttle = frozen || dead || !engineReady() ? 0 : inp.throttle;
    const handbrake = frozen || inp.handbrake;

    // Con la dirección dañada, el coche tira un poco hacia un lado.
    const pull = d.region.front > 30 ? 0.06 : 0;
    const speedFactor = Math.min(Math.abs(speed) / TUNING.maxSpeed, 1);
    const targetSteer = ((frozen || dead ? 0 : inp.steer) * TUNING.maxSteer + pull) * (1 - 0.55 * speedFactor);
    steer.current += (targetSteer - steer.current) * Math.min(1, TUNING.steerSpeed * dt);
    carState.steer = steer.current / TUNING.maxSteer;
    carState.handbrake = inp.handbrake && !dead;

    // ── Caja de cambios y motor ──
    const game = useGame.getState();
    const mode = game.driveMode;
    // El piloto automático del recorrido guiado siempre conduce en automática.
    const manual = game.transmission === "manual" && !autopilot.active;
    const dtn = drivetrain;
    const now = performance.now();
    // Reversa: al pedir marcha atrás parado entra sola (en las dos cajas); al acelerar vuelve a 1ª.
    if (throttle < 0 && speed < 0.5 && dtn.gear > 0) setGear(-1);
    else if (throttle > 0 && speed > -0.5 && dtn.gear < 0) setGear(1);
    let rpm = wheelRpm(speed, dtn.gear, mode);
    // Automática: sube al acercarse al corte (antes si se va suave) y baja cuando el motor cae.
    if (!manual && dtn.gear > 0 && now > dtn.shiftUntil) {
      if (rpm > (throttle > 0.1 ? 0.88 : 0.62) && dtn.gear < MAX_GEAR) setGear(dtn.gear + 1);
      else if (dtn.gear > 1 && rpm < 0.32) setGear(dtn.gear - 1);
      rpm = wheelRpm(speed, dtn.gear, mode);
    }
    const shifting = now < dtn.shiftUntil;
    const low = mode === "4L" ? LOW_RANGE.force : 1;
    const effRpm = clutchRpm(rpm, dtn.gear);
    // El motor rinde menos cuanto más dañado está.
    const health = 0.55 + 0.45 * (carState.health / MAX_HEALTH);
    const gearForce = dtn.gear < 0 ? TUNING.reverseForce / TUNING.engineForce : GEAR_FORCE[dtn.gear]!;
    const enginePower = shifting || rpm >= 1 ? 0 : TUNING.engineForce * gearForce * low * torqueAt(effRpm) * health;
    dtn.lug = manual && throttle > 0.1 && dtn.gear >= 2 && rpm < 0.2;
    // Rpm que se ven y se oyen: ralentí, embrague patinando al arrancar, o en el aire revolucionado.
    let shownRpm = Math.max(IDLE, rpm);
    if (throttle !== 0 && !shifting) shownRpm = Math.max(shownRpm, effRpm + 0.06 * Math.abs(throttle));
    if (!carState.grounded && throttle !== 0) shownRpm = Math.min(1.02, shownRpm + 0.35 * Math.abs(throttle));
    dtn.rpm = !game.engineOn || dead ? 0 : Math.min(1.02, shownRpm);

    let engine = 0;
    let brake = 0;
    // El freno también es progresivo (gatillo, pedal táctil o tecla mantenida).
    const brakeFor = (amount: number) => TUNING.brakeForce * Math.min(1, 0.2 + 0.8 * amount);
    if (throttle > 0) {
      if (speed < -0.5) brake = brakeFor(throttle);
      else if (speed < TUNING.maxSpeed) engine = enginePower * throttle;
    } else if (throttle < 0) {
      if (speed > 0.5) brake = brakeFor(-throttle);
      else if (speed > -TUNING.maxReverse) engine = -enginePower * -throttle;
    } else {
      // Freno motor: más fuerte en marchas cortas y en 4L (para bajar cuestas despacio).
      brake = dead ? 1.5 : TUNING.rollingBrake + (game.engineOn && !shifting ? Math.min(1, rpm) * (mode === "4L" ? 0.9 : 0.3) : 0);
    }
    if (frozen) brake = TUNING.brakeForce * 2;

    // Lodo bajo el coche (0..1): las llantas agarran poco y el barro frena.
    {
      const t = b.translation();
      // Isla: pozas de lodo. Mundo de carreras: charcos de lodo / arena suelta / nieve de la pista.
      carState.mud = carState.grounded ? (useWorldMode.getState().arena ? arenaMudAt(t.x, t.z) : mudAt(t.x, t.z)) : 0;
      // Hielo (mundo de carreras): las llantas casi no agarran, ni de frente ni de lado.
      carState.ice = carState.grounded && useWorldMode.getState().arena ? arenaIceAt(t.x, t.z) : 0;
    }
    const mud = carState.mud;
    const ice = carState.ice;
    // En el lodo las llantas patinan: la fuerza útil depende de la tracción (en 2H no alcanza
    // para vencer el barro; en 4H se sale despacio y en 4L con soltura). El motor se revoluciona.
    if (mud > 0.02 && engine !== 0) {
      const cap = MUD_TRACTION[mode];
      const lim = Math.abs(engine) * (1 - mud) + cap * mud;
      if (Math.abs(engine) > lim) {
        engine = Math.sign(engine) * lim;
        dtn.rpm = Math.max(dtn.rpm, Math.min(1, 0.45 + 0.45 * Math.abs(throttle)));
      }
    }
    // Hielo: las llantas patinan al acelerar (el motor se revoluciona) y los frenos casi no detienen.
    // (El agarre lateral y de frente baja más abajo; el freno de Rapier no depende de él, por eso aquí.)
    if (ice > 0.02 && !frozen) {
      if (engine !== 0) {
        engine *= 1 - ice * ICE_TRACTION_LOSS;
        dtn.rpm = Math.max(dtn.rpm, Math.min(1, 0.35 + 0.5 * Math.abs(throttle) * ice));
      }
      brake *= 1 - ice * ICE_BRAKE_LOSS;
    }
    // Reparto de tracción: 2H solo atrás; 4H/4L a las cuatro (40/60).
    const split = mode === "2H" ? { front: 0, rear: 0.5 } : { front: 0.2, rear: 0.3 };
    // El freno de mano bloquea las traseras: derrapan si se va rápido y sujetan el coche parado.
    const hb = handbrake && !frozen;
    const sliding = hb && Math.abs(speed) > 1.5;
    // Con la palanca puesta y casi parado, el coche no arranca (aunque sea 4x4): el motor solo se revoluciona.
    if (hb && parking.on && Math.abs(speed) < 4 && engine !== 0) {
      engine = 0;
      dtn.rpm = Math.max(dtn.rpm, 0.3 + 0.4 * Math.abs(throttle));
    }

    let grounded = 0;
    for (let i = 0; i < 4; i++) {
      const rear = i >= 2;
      c.setWheelEngineForce(i, engine * (rear ? split.rear : split.front));
      c.setWheelSteering(i, rear ? 0 : steer.current);
      c.setWheelBrake(i, rear && hb ? Math.max(brake, TUNING.handbrakeForce) : brake);
      const wet = 1 - envState.rain * 0.28;
      const grip = (1 - mud * (mode === "4L" ? 0.6 : 0.72)) * (1 - ice * ICE_GRIP_LOSS);
      c.setWheelFrictionSlip(i, (rear && sliding ? TUNING.driftFrictionSlip : TUNING.frictionSlip) * wet * grip);
      c.setWheelSideFrictionStiffness(i, (rear && sliding ? TUNING.driftSideStiffness : 1) * (1 - ice * ICE_SIDE_LOSS));
      if (c.wheelIsInContact(i)) grounded++;
    }

    // Las ruedas solo apoyan en suelo y objetos fijos: los ladrillos y piezas sueltas no levantan el coche.
    c.updateVehicle(dt, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC);

    // Arroyo: el agua frena (más cuanto más hondo) y lava el barro.
    {
      const t = b.translation();
      const wy = waterAt(t.x, t.z);
      const depth = wy === null ? 0 : Math.max(0, Math.min(1, wy - heightAt(t.x, t.z)));
      carState.water = depth > 0 && t.y < (wy ?? 0) + 1.6 ? depth : 0;
      if (carState.water > 0) {
        const v = b.linvel();
        const k = TUNING.chassisMass * carState.water * 1.1 * dt;
        b.applyImpulse({ x: -v.x * k, y: 0, z: -v.z * k }, true);
      }
    }
    // Lodo: resistencia que se opone al avance (en 2H uno se queda atascado; en 4x4 se sale).
    if (mud > 0.02) {
      const v = b.linvel();
      const hv = Math.hypot(v.x, v.z);
      if (hv > 0.05) {
        const f = (mud * (TUNING.mudDrag + 60 * hv) * dt) / hv;
        b.applyImpulse({ x: -v.x * f, y: 0, z: -v.z * f }, true);
      }
    }

    // Mundo de carreras: fuera del camino se avanza mucho más lento (obliga a ir por la pista).
    // Empieza un poco después del borde y llega a tope en 3 m; arriba de OFFROAD_MAX frena con fuerza.
    {
      const t = b.translation();
      const off = carState.grounded && useWorldMode.getState().arena ? Math.max(0, Math.min(1, (arenaRoadDistance(t.x, t.z) - ARENA.road - 1) / 3)) : 0;
      carState.offroad = off;
      if (off > 0) {
        const v = b.linvel();
        const hv = Math.hypot(v.x, v.z);
        const cap = OFFROAD_MAX + (1 - off) * 14;
        if (hv > cap) {
          const k = (1 - Math.exp(-dt / OFFROAD_TAU)) * ((hv - cap) / hv) * b.mass();
          b.applyImpulse({ x: -v.x * k, y: 0, z: -v.z * k }, true);
        }
      }
    }

    // Asistencias arcade.
    const rot = b.rotation();
    _q.set(rot.x, rot.y, rot.z, rot.w);
    _up.set(0, 1, 0).applyQuaternion(_q);
    if (grounded >= 2) {
      // Barra estabilizadora: torque contra el balanceo alrededor del eje longitudinal.
      _fwd.set(0, 0, 1).applyQuaternion(_q);
      _right.crossVectors(_fwd, _up);
      const rollAngle = _right.y;
      const av = b.angvel();
      const rollRate = av.x * _fwd.x + av.y * _fwd.y + av.z * _fwd.z;
      const ar = (-rollAngle * TUNING.antiRollAngle - rollRate * TUNING.antiRollDamping) * dt;
      b.applyTorqueImpulse({ x: _fwd.x * ar, y: _fwd.y * ar, z: _fwd.z * ar }, true);

      const df = -TUNING.downforce * Math.abs(speed) * TUNING.chassisMass * dt;
      b.applyImpulse({ x: _up.x * df, y: _up.y * df, z: _up.z * df }, true);
      if (sliding && !dead && Math.abs(speed) > 5) {
        b.applyTorqueImpulse({ x: 0, y: inp.steer * 9 * dt * Math.sign(speed), z: 0 }, true);
      }
    } else if (!frozen && !dead) {
      // Control en el aire (arcade): se fija una velocidad angular objetivo por eje local.
      // Sin Espacio, al estilo GTA: A/D ladean (y giran un poco) y W/S inclinan el morro.
      // Con Espacio (freno de mano / botón derrape) se hacen acrobacias: Espacio + A/D = giro,
      // Espacio + W/S = mortal. Se activa tras un instante en el aire para que los baches no hagan
      // girar el coche. Volcado en el suelo también entra aquí: así A/D sirven para levantarse.
      const arm = airArm.current;
      if (airTime.current === 0) {
        arm.steer = Math.abs(inp.steer) < 0.05;
        arm.pitch = Math.abs(inp.pitch) < 0.05;
      }
      if (Math.abs(inp.steer) < 0.05) arm.steer = true;
      if (Math.abs(inp.pitch) < 0.05) arm.pitch = true;
      airTime.current += dt;
      if (airTime.current > 0.18) {
        const av = b.angvel();
        const trick = frozen || inp.trick;
        const ramp = Math.min(1, (airTime.current - 0.18) * 4);
        const gain = Math.min(1, dt * 7) * ramp;
        const axis = (lx: number, ly: number, lz: number, inertia: number, input: number, rate: number) => {
          if (Math.abs(input) < 0.05) return;
          _axis.set(lx, ly, lz).applyQuaternion(_q);
          const cur = av.x * _axis.x + av.y * _axis.y + av.z * _axis.z;
          const imp = inertia * (input * rate - cur) * gain;
          b.applyTorqueImpulse({ x: _axis.x * imp, y: _axis.y * imp, z: _axis.z * imp }, true);
        };
        if (trick) {
          axis(0, 1, 0, 200, inp.steer, TUNING.airSpinRate);
          axis(1, 0, 0, 180, inp.throttle, TUNING.airFlipRate);
        } else {
          const steerIn = arm.steer ? inp.steer : 0;
          const pitchIn = arm.pitch ? inp.pitch : 0;
          axis(0, 1, 0, 200, inp.steer, 1.2);
          axis(0, 0, 1, 170, -steerIn, AIR_ROLL_RATE);
          axis(1, 0, 0, 180, pitchIn, AIR_PITCH_RATE);
          // Volcado y casi quieto (apoyado en el techo o de lado): un empujón de rodar más fuerte,
          // porque el suelo frena el giro. Con A/D el coche se da la vuelta solo.
          _up.set(0, 1, 0).applyQuaternion(_q);
          if (_up.y < 0.6 && Math.abs(speed) < 4 && Math.abs(steerIn) > 0.1) {
            _fwd.set(0, 0, 1).applyQuaternion(_q);
            const k = -steerIn * SELF_RIGHT_TORQUE * dt;
            b.applyTorqueImpulse({ x: _fwd.x * k, y: _fwd.y * k, z: _fwd.z * k }, true);
          }
        }
      }
    }
    if (grounded >= 2) airTime.current = 0;

    carState.grounded = grounded >= 2;
    carState.drifting = grounded >= 2 && handbrake && !frozen && !dead && Math.abs(speed) > 6;
    // (En modo foto el coche está frenado, pero sin luces de freno que tiñan la foto.)
    carState.braking = brake >= TUNING.brakeForce * 0.2 && !useGame.getState().photoMode;
    carState.speed = speed;
  });

  // Detección de choques: cambio brusco de velocidad entre pasos.
  useAfterPhysicsStep(() => {
    const b = body.current;
    if (!b) return;
    const d = damage.current;
    const v = b.linvel();
    _dv.set(v.x - d.prevVel.x, v.y - d.prevVel.y, v.z - d.prevVel.z);
    d.prevVel.set(v.x, v.y, v.z);
    if (d.skip > 0) {
      d.skip--;
      return;
    }
    const mag = Math.hypot(_dv.x, _dv.z) + Math.abs(_dv.y) * 0.35;
    // Sonido de golpe incluso en toques suaves (cajas, conos) que no dañan el coche.
    if (mag > 1.6) {
      gameAudio.impact(mag / 16);
      rumble(mag / 14, mag / 10, 90 + Math.min(260, mag * 18));
    }
    if (mag > DAMAGE.threshold && (!d.pending || mag > d.pending.length())) d.pending = _dv.clone();
  });

  // ── Visuales, reinicio y teletransporte (una vez por frame) ──

  useFrame((_, delta) => {
    const c = controller.current;
    const b = body.current;
    const g = chassis.current;
    if (!c || !b || !g) return;
    const game = useGame.getState();
    const d = damage.current;

    // Teletransporte desde el menú (incluye pasar por el taller).
    if (game.teleportTo) {
      const [rx, rz] = RALLY.start.position;
      const t =
        game.teleportTo === "spawn"
          ? SPAWN
          : game.teleportTo === "rally"
            ? { position: [rx, heightAt(rx, rz) + 1.6, rz] as [number, number, number], yaw: RALLY.start.yaw }
            : game.teleportTo === "sierra"
              ? { position: [SIERRA_SPAWN.position[0], heightAt(...SIERRA_SPAWN.position) + 1.6, SIERRA_SPAWN.position[1]] as [number, number, number], yaw: SIERRA_SPAWN.yaw }
              : game.teleportTo === "desierto"
                ? { position: [DESERT_SPAWN.position[0], heightAt(...DESERT_SPAWN.position) + 1.6, DESERT_SPAWN.position[1]] as [number, number, number], yaw: DESERT_SPAWN.yaw }
                : spawnForZone(game.teleportTo);
      placeCar(t.position, t.yaw);
      repair();
      recenterCamera();
      game.clearTeleport();
    }

    // Empujón de otro jugador que nos chocó (en su pantalla).
    if (carState.hitPush.dvx !== 0 || carState.hitPush.dvz !== 0 || carState.hitPush.dw !== 0) {
      const lv = b.linvel();
      b.setLinvel({ x: lv.x + carState.hitPush.dvx, y: lv.y, z: lv.z + carState.hitPush.dvz }, true);
      const av = b.angvel();
      b.setAngvel({ x: av.x, y: av.y + carState.hitPush.dw, z: av.z }, true);
      carState.hitPush = { dvx: 0, dvz: 0, dw: 0 };
      d.skip = 2;
    }

    // Daño de explosiones cercanas (y de choques con otros jugadores).
    if (externalHit.amount > 0) {
      const amount = externalHit.amount;
      externalHit.amount = 0;
      const r0 = b.rotation();
      const toward = new Vector3(externalHit.from.x - carState.position.x, 0, externalHit.from.z - carState.position.z)
        .applyQuaternion(new Quaternion(r0.x, r0.y, r0.z, r0.w).invert());
      toward.y = 0;
      if (toward.lengthSq() < 1e-4) toward.set(0, 0, 1);
      if (!carState.noDamage) applyImpact(toward.normalize(), amount);
      // El empuje de la explosión no debe contar además como choque.
      d.skip = 2;
    }

    // Choques detectados en los pasos de física. Se procesan aquí, una vez por frame y DESPUÉS de que
    // Rapier entregue los eventos de colisión (árboles, objetos dinámicos), para saber si fue un golpe blando.
    if (d.pending) {
      const dv = d.pending;
      d.pending = null;
      const mag = Math.hypot(dv.x, dv.z) + Math.abs(dv.y) * 0.35;
      let amount = (mag - DAMAGE.threshold) * DAMAGE.perMs;
      if (carState.smashed) amount *= 0.35;
      if (carState.noDamage) amount = 0;
      if (performance.now() < carState.softHitUntil) amount *= 0.15;
      // Choque con otro jugador: su daño ya lo calculó lib/carHits con las dos velocidades.
      if (performance.now() < carState.mpHitUntil) amount = 0;
      if (performance.now() < carState.freeHitUntil) amount = 0;
      carState.smashed = false;
      // Dirección hacia el obstáculo = opuesta al cambio de velocidad, en espacio del coche.
      const r = b.rotation();
      _qInv.set(r.x, r.y, r.z, r.w).invert();
      const toward = new Vector3(-dv.x, 0, -dv.z).applyQuaternion(_qInv);
      toward.y = 0;
      if (toward.lengthSq() > 1e-6 && amount > 0.5) applyImpact(toward.normalize(), amount);
    }


    if (carState.debugImpact) {
      const hit = carState.debugImpact;
      carState.debugImpact = null;
      applyImpact(new Vector3(hit.x, 0, hit.z).normalize(), hit.amount);
    }
    if (carState.debugPlace) {
      placeCar(carState.debugPlace.position, carState.debugPlace.yaw, carState.debugPlace.roll);
      carState.debugPlace = null;
    }

    // Ruedas: suspensión, giro y rodadura.
    for (let i = 0; i < 4; i++) {
      const wheel = wheelRefs.current[i];
      const conn = WHEELS[i];
      if (!wheel || !conn) continue;
      const susp = c.wheelSuspensionLength(i) ?? TUNING.suspensionRest;
      wheel.position.set(conn[0], conn[1] - susp, conn[2]);
      wheel.rotation.y = c.wheelSteering(i) ?? 0;
      const spin = wheel.children[0];
      // Con el freno de mano las traseras se ven bloqueadas.
      if (spin && !(i >= 2 && carState.handbrake)) spin.rotation.x = c.wheelRotation(i) ?? 0;
    }

    // Luces: faros, haces y luces traseras según el interruptor.
    const lightsOn = game.lightsOn && !carState.destroyed;
    m.headlight.emissiveIntensity = carState.destroyed ? 0 : lightsOn ? 7 : 0.35;
    // (Valores moderados: muy altos, el tonemapping final las "quema" a blanco en vez de rojo.)
    m.taillight.emissiveIntensity = carState.destroyed ? 0.2 : carState.braking ? 2.6 : lightsOn ? 1.5 : 0.6;
    // Faros: algo más intensos de noche (el ojo se adapta a la oscuridad).
    for (const s of spots.current) if (s) s.intensity = lightsOn ? 110 + Math.max(envState.night, tunnelState.dark) * 70 : 0;
    // Reflejo rojo de las luces traseras en el suelo.
    // Desde la cabina se apaga: su brillo se reflejaba en el parabrisas como dos puntos rojos.
    const tail = carState.destroyed || cameraControl.mode === "cockpit" ? 0 : carState.braking ? 5 : lightsOn ? 2 : 0;
    for (const l of tailLights.current) if (l) l.intensity = tail * 1.7;
    const glow = carState.destroyed ? 0 : carState.braking ? 0.7 : lightsOn ? 0.3 : 0;
    for (const gm of brakeGlows.current) {
      if (!gm) continue;
      gm.visible = glow > 0;
      (gm.material as MeshBasicMaterial).opacity = glow;
    }
    // Reversa: luces blancas al ir hacia atrás.
    m.reverse.emissiveIntensity = !carState.destroyed && carState.speed < -0.4 ? 3.5 : 0;

    // Direccionales manuales (Z / X) que se cancelan solas al terminar la vuelta,
    // como las de verdad (+ intermitentes de emergencia con Q o si vuelca).
    const bk = blink.current;
    const want = carState.destroyed ? 0 : game.blinker;
    if (want !== 0) {
      if (bk.side !== want) {
        bk.side = want;
        bk.turned = 0;
        bk.prevYaw = carState.yaw;
      }
      let dy = carState.yaw - bk.prevYaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      bk.prevYaw = carState.yaw;
      // Ángulo girado hacia el lado de la direccional (+yaw = izquierda).
      bk.turned = Math.max(0, bk.turned + dy * want);
      if (bk.turned > 0.9 && Math.abs(carState.steer) < 0.15) game.setBlinker(0);
    } else bk.side = 0;
    const hazards = (game.hazards || upsideTimer.current > 1.2) && !carState.destroyed;
    const active = hazards || bk.side !== 0;
    if (active && !bk.active) bk.phase = 0;
    bk.active = active;
    bk.phase += delta;
    const on = active && bk.phase % 0.72 < 0.4;
    if (on !== bk.on) {
      bk.on = on;
      if (active || !on) gameAudio.blinker(on);
    }
    const onL = on && (hazards || bk.side > 0);
    const onR = on && (hazards || bk.side < 0);
    carState.blinkL = onL;
    carState.blinkR = onR;
    m.blinkL.emissiveIntensity = onL ? 2 : 0.25;
    m.blinkR.emissiveIntensity = onR ? 2 : 0.25;
    // Halo ámbar (delante y detrás): se distingue aunque estén puestas las luces o se frene.
    blinkGlows.current.forEach((g, i) => {
      if (g) g.visible = (i % 2 === 0 ? onL : onR) && !carState.destroyed;
    });
    // Underglow: luz neón real bajo el coche + resplandor en el suelo.
    const ug = UNDERGLOW_COLORS[game.underglow] ?? null;
    if (underLight.current) {
      underLight.current.intensity = ug && !carState.destroyed ? 22 : 0;
      if (ug) underLight.current.color.set(ug);
    }
    if (underGlow.current) {
      underGlow.current.visible = !!ug && !carState.destroyed;
      if (ug) (underGlow.current.material as MeshBasicMaterial).color.set(ug);
    }
    if (underStrip.current) {
      underStrip.current.visible = !!ug && !carState.destroyed;
      if (ug) (underStrip.current.material as MeshBasicMaterial).color.set(ug);
    }

    // Estado compartido (posición interpolada del objeto renderizado).
    g.getWorldPosition(carState.position);
    g.getWorldQuaternion(carState.quaternion);
    _fwd.set(0, 0, 1).applyQuaternion(carState.quaternion);
    carState.yaw = Math.atan2(_fwd.x, _fwd.z);

    // Barro: se acumula en tierra y pasto, se lava en el arroyo y con la lluvia.
    {
      const fdt = Math.min(delta, 0.1);
      const v = Math.abs(carState.speed);
      const p = carState.position;
      let dirt = carState.dirt;
      if (carState.water > 0.05) dirt -= fdt * (0.12 + v * 0.03);
      else if (carState.mud > 0.1) dirt += fdt * carState.mud * (0.12 + Math.min(v, 10) * 0.03);
      else if (carState.grounded && v > 2.5 && !isOnRoad(p.x, p.z)) dirt += fdt * 0.0025 * Math.min(v, 22) * (envState.rain > 0.3 ? 2 : 1);
      dirt -= fdt * 0.025 * envState.rain;
      carState.dirt = Math.min(1, Math.max(0, dirt));
      mudUniforms.uDirt.value = carState.dirt;
      mudUniforms.uCarInv.value.copy(g.matrixWorld).invert();
    }
    const lv = b.linvel();
    carState.velocity.set(lv.x, lv.y, lv.z);
    carState.yawRate = b.angvel().y;
    // Deslizamiento lateral = velocidad proyectada sobre el eje derecho del coche.
    _up.set(1, 0, 0).applyQuaternion(carState.quaternion);
    carState.slip = Math.abs(lv.x * _up.x + lv.z * _up.z);
    carState.engine.copy(ENGINE_LOCAL);
    g.localToWorld(carState.engine);
    for (let i = 0; i < 2; i++) {
      const wheel = wheelRefs.current[i + 2];
      if (wheel) wheel.getWorldPosition(carState.rearWheels[i]!);
    }

    // Suspensión visual de la carrocería (muelle amortiguado excitado por la inercia).
    const sp = susp.current;
    const sdt = Math.min(delta, 0.05);
    if (sdt > 0) {
      _acc.copy(carState.velocity).sub(sp.prevV).divideScalar(sdt);
      sp.prevV.copy(carState.velocity);
      _acc.clampLength(0, 60);
      sp.acc.lerp(_acc, Math.min(1, sdt * 18));
      // Fuerza específica (aceleración + gravedad) en ejes del coche.
      _p.set(sp.acc.x, sp.acc.y + 9.81, sp.acc.z).applyQuaternion(_qInv.copy(carState.quaternion).invert());
      const hT = Math.max(-0.16, Math.min(0.09, -(_p.y - 9.81) * BODY_SPRING.heave));
      const pT = Math.max(-0.07, Math.min(0.07, -_p.z * BODY_SPRING.pitch));
      const rT = Math.max(-0.07, Math.min(0.07, _p.x * BODY_SPRING.roll));
      const n = Math.ceil(sdt / (1 / 120));
      const h = sdt / n;
      for (let i = 0; i < n; i++) {
        sp.hv += ((hT - sp.h) * BODY_SPRING.k - sp.hv * BODY_SPRING.c) * h;
        sp.pv += ((pT - sp.p) * BODY_SPRING.k - sp.pv * BODY_SPRING.c) * h;
        sp.rv += ((rT - sp.r) * BODY_SPRING.k - sp.rv * BODY_SPRING.c) * h;
        sp.h += sp.hv * h;
        sp.p += sp.pv * h;
        sp.r += sp.rv * h;
      }
      sp.h = Math.max(-0.2, Math.min(0.14, sp.h));
      if (bodyRef.current) {
        bodyRef.current.position.y = sp.h;
        bodyRef.current.rotation.set(sp.p, 0, sp.r);
      }
    }
    // Suspensión: amortiguador (carrocería → mangueta) y brazos en "A" (chasis → mangueta).
    // Los puntos de la carrocería siguen al muelle visual (altura, cabeceo e inclinación).
    const bodyY = (x: number, y: number, z: number) => y + sp.h - sp.p * z + sp.r * x;
    for (let i = 0; i < 4; i++) {
      const wheel = wheelRefs.current[i];
      const conn = WHEELS[i];
      if (!wheel || !conn) continue;
      const sx = Math.sign(conn[0]);
      const z = conn[2];
      const hubX = sx * (Math.abs(conn[0]) - SUSP.hubInset);
      const wy = wheel.position.y;
      const sh = shocks.current[i];
      if (sh) {
        const tx = sx * SUSP.shockTop[0]!;
        _sa.set(tx, bodyY(tx, SUSP.shockTop[1]!, z), z);
        _sb.set(hubX, wy + 0.04, z);
        stretchBetween(sh, _sa, _sb);
      }
      const sh2 = shafts.current[i];
      if (sh2) {
        const dx = sx * 0.16;
        _sa.set(dx, bodyY(dx, DIFF_Y, z), z);
        _sb.set(hubX, wy, z);
        stretchBetween(sh2, _sa, _sb);
      }
      for (let k = 0; k < 2; k++) {
        const arm = arms.current[i * 2 + k];
        if (!arm) continue;
        const px = sx * SUSP.armPivot[0]!;
        const pz = z + (k ? 1 : -1) * SUSP.armPivot[2]!;
        _sa.set(px, bodyY(px, SUSP.armPivot[1]!, pz), pz);
        _sb.set(hubX, wy - 0.06, z);
        stretchBetween(arm, _sa, _sb);
      }
    }

    // Reparación ahí mismo (botón Reparar / tecla Y, ver lib/repair).
    if (carState.repairRequest) {
      carState.repairRequest = false;
      if (!carState.destroyed) {
        repair();
        gameAudio.chime(2);
      }
    }

    // Colocación pedida desde fuera (parrilla de salida de una carrera).
    if (carState.placeRequest) {
      const r = carState.placeRequest;
      carState.placeRequest = null;
      placeCar(r.position, r.yaw);
      if (r.repair) repair();
      recenterCamera();
    }

    // Reaparecer tras explotar, reparado (en carrera: en el último checkpoint y más rápido).
    if (carState.destroyed && performance.now() - d.destroyedAt > (carState.respawnDelay ?? DAMAGE.respawnDelay) * 1000) {
      const rp = carState.respawnPoint;
      const p = carState.position;
      if (rp) placeCar(rp.position, rp.yaw);
      else placeCar([p.x, groundBelow(p.x, p.y, p.z) + 1.6, p.z], carState.yaw);
      repair();
    }

    // Protección al reaparecer: el coche se ve completo pero semitransparente, latiendo suave
    // (desde la cabina no: taparía la vista).
    if (chassis.current) {
      const left = carState.spawnGhostUntil - performance.now();
      const ghost = left > 0 && cameraControl.mode !== "cockpit";
      setGhostLook(chassis.current, ghost ? 0.4 + 0.12 * Math.sin(performance.now() / 110) : null);
    }

    // ¿Volcado? Mostrar aviso tras un momento y permitir R.
    _up.set(0, 1, 0).applyQuaternion(carState.quaternion);
    upsideTimer.current = _up.y < 0.3 && Math.abs(carState.speed) < 3 && !carState.destroyed ? upsideTimer.current + delta : 0;
    game.setUpsideDown(upsideTimer.current > 1.2);
    if (upsideTimer.current > AUTO_FLIP_DELAY) {
      upsideTimer.current = 0;
      input.resetRequested = true;
    }

    if (input.resetRequested) {
      input.resetRequested = false;
      if (!carState.destroyed && carState.respawnPoint) {
        // En carrera, R lleva al último checkpoint.
        placeCar(carState.respawnPoint.position, carState.respawnPoint.yaw);
        recenterCamera();
      } else if (!carState.destroyed) {
        // Se apoya sobre lo que haya debajo (terreno, puente…), no sobre la altura actual: así,
        // pulsar R varias veces seguidas no lo va subiendo cada vez más.
        const p = carState.position;
        placeCar([p.x, groundBelow(p.x, p.y, p.z) + 1.6, p.z], carState.yaw);
      }
    }
    // Caída al vacío. En el mundo de carreras se vuelve al último checkpoint (no a la isla).
    if (useWorldMode.getState().arena) {
      const p = carState.position;
      if (p.y < heightAt(p.x, p.z) - 8 || p.y < -80) {
        const rp = carState.respawnPoint;
        if (rp) placeCar(rp.position, rp.yaw);
        else placeCar([p.x, heightAt(p.x, p.z) + 1.6, p.z], carState.yaw);
      }
      // Muy lejos de la pista (un martillazo, un salto sin control…): unos segundos para volver
      // y si no, al último checkpoint. Fuera del mapa o lejísimos, casi de inmediato.
      const rp = carState.respawnPoint;
      if (rp && !carState.destroyed && !carState.frozen) {
        const far = arenaTrackDistance(p.x, p.z);
        const outside = Math.abs(p.x - ARENA.center[0]) > ARENA_HALF - 20 || Math.abs(p.z - ARENA.center[1]) > ARENA_HALF - 20;
        if (outside || far > OUT_VERY_FAR) outTimer.current += delta * 3;
        else if (far > OUT_FAR) outTimer.current += delta;
        // Del otro lado de un barandal no se puede volver: al checkpoint en ~2 s.
        else if (arenaOutsideRails(p.x, p.z)) outTimer.current += delta * 1.5;
        else {
          if (outTimer.current > 0 && outShown.current) game.showNotice("👍 De vuelta en la pista", 900);
          outTimer.current = 0;
          outShown.current = 0;
        }
        if (outTimer.current > 0) {
          const left = Math.ceil(OUT_SECONDS - outTimer.current);
          if (left > 0 && left !== outShown.current) {
            outShown.current = left;
            game.showNotice(`⚠️ Fuera de la pista: vuelve o reapareces en ${left}…`, 1100);
          }
        }
        if (outTimer.current >= OUT_SECONDS) {
          outTimer.current = 0;
          outShown.current = 0;
          placeCar(rp.position, rp.yaw);
          recenterCamera();
          game.showNotice("📍 De vuelta en el último checkpoint", 1800);
        }
      } else outTimer.current = 0;
    } else if (carState.position.y < -6) {
      placeCar(SPAWN.position, SPAWN.yaw);
      repair();
    }

    // ¿Acelerando con el freno de mano puesto? Se avisa una vez.
    const ph = parkHint.current;
    if (!parking.on) ph.shown = false;
    else if (!ph.shown && Math.abs(input.throttle) > 0.3 && Math.abs(carState.speed) < 2 && !autopilot.active) {
      ph.t += delta;
      if (ph.t > 1) {
        ph.shown = true;
        game.showNotice("🅿️ Tienes el freno de mano puesto: quítalo con Espacio", 2600);
      }
    } else ph.t = 0;

    hudTick.current += delta;
    if (hudTick.current > 0.1) {
      hudTick.current = 0;
      game.setSpeed(Math.round(Math.abs(carState.speed) * 3.6));
      game.setGearLabel(gearLabel(game.transmission, game.engineOn));
      let zone: (typeof ZONES)[number]["id"] | null = null;
      for (const z of ZONES) {
        if (Math.hypot(carState.position.x - z.position[0], carState.position.z - z.position[1]) < ZONE_PAD_RADIUS + 8) zone = z.id;
      }
      game.setCurrentZone(zone);
    }
  });

  return (
    <>
      <RigidBody
        ref={body}
        colliders={false}
        position={SPAWN.position}
        rotation={[0, SPAWN.yaw, 0]}
        canSleep={false}
        angularDamping={1.2}
        linearDamping={0.15}
        ccd
        name="car"
        onCollisionEnter={(payload) => {
          // Chocar contra algo que se mueve (árbol derribado, cajas, ladrillos, piezas) es un golpe "blando".
          // Otros jugadores: también golpe blando (chocar entre amigos no destroza el coche).
          if (payload.other.rigidBody?.isDynamic()) {
            carState.softHitUntil = performance.now() + 300;
            // Objetos muy livianos (los cubos de los muros que se rompen): no dañan nada.
            if (payload.other.rigidBody.mass() < 2) carState.freeHitUntil = performance.now() + 300;
          }
          // Otro jugador: rebote según la velocidad y el peso de los dos (ver lib/carHits).
          const other = payload.other.rigidBody;
          const id = other && payload.other.rigidBodyObject?.name === "remote-car" ? remoteByHandle.get(other.handle) : undefined;
          if (id) {
            carState.mpHitUntil = performance.now() + 300;
            const r = resolveContact(id, TUNING.chassisMass);
            const b = body.current;
            if (r && b) {
              const v = carState.velocity;
              b.setLinvel({ x: v.x + r.dvx, y: b.linvel().y, z: v.z + r.dvz }, true);
              const av = b.angvel();
              b.setAngvel({ x: av.x, y: carState.yawRate + r.dw, z: av.z }, true);
              // El cambio de velocidad ya es el del choque calculado: que no cuente otra vez como golpe genérico.
              damage.current.skip = 2;
              damage.current.prevVel.set(v.x + r.dvx, b.linvel().y, v.z + r.dvz);
            }
          }
        }}
      >
        {/* Carrocería. Centro de masa bajo (≈0.6 m sobre el suelo): el coche apenas se inclina en las curvas. */}
        <CuboidCollider
          args={[1.0, 0.4, 2.05]}
          position={[0, 0.36, 0]}
          friction={0.3}
          restitution={0.1}
          massProperties={{
            mass: TUNING.chassisMass,
            centerOfMass: { x: 0, y: -0.46, z: 0 },
            principalAngularInertia: { x: 180, y: 200, z: 60 },
            angularInertiaLocalFrame: { x: 0, y: 0, z: 0, w: 1 },
          }}
        />
        {/* Cabina, techo y portaequipajes (sin masa): al volcar, el coche se apoya en el techo y no atraviesa el suelo. */}
        <CuboidCollider args={[0.92, 0.52, 1.4]} position={[0, 1.26, CABIN_Z]} friction={0.4} restitution={0.05} density={0} />
        <group ref={chassis}>
          <group ref={bodyRef}>
            <CarBody key={cfg.type} m={m} parts={parts} dents={dents} glass={glass} cfg={cfg} />
            <CarInterior m={m} rearSeat={cfg.type === "clasica" || cfg.type === "overland"} />
            <Wipers glass={glass} />
            {/* Resplandor de las calaveras (freno / luces) */}
            {[-0.8, 0.8].map((x, i) => (
              <mesh key={x} ref={(el) => void (brakeGlows.current[i] = el)} position={[x, 0.56, -2.08]} rotation-y={Math.PI} visible={false} renderOrder={2}>
                <planeGeometry args={[0.7, 0.7]} />
                <meshBasicMaterial map={glowTex} color="#ff2236" transparent opacity={0} blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
              </mesh>
            ))}
            {/* Halo de las direccionales, encima del de las calaveras */}
            {(
              [
                [0.64, 0.27, 2.1, 0],
                [-0.64, 0.27, 2.1, 0],
                [0.8, 0.28, -2.09, Math.PI],
                [-0.8, 0.28, -2.09, Math.PI],
              ] as const
            ).map(([x, y, z, ry], i) => (
              <mesh key={i} ref={(el) => void (blinkGlows.current[i] = el)} position={[x, y, z]} rotation-y={ry} visible={false} renderOrder={3}>
                <planeGeometry args={[1, 1]} />
                {/* Mezcla normal (no aditiva): sobre el rojo de las calaveras sigue viéndose ámbar, no blanco. */}
                <meshBasicMaterial map={glowTex} color="#ff8a00" transparent opacity={0.9} depthWrite={false} toneMapped={false} />
              </mesh>
            ))}
          </group>
          {WHEELS.map((_, i) => (
            <group key={i}>
              <group ref={(el) => void (shocks.current[i] = el)}>
                <mesh geometry={springGeo} material={springMat} castShadow />
                <mesh geometry={damperGeo} material={damperMat} scale={[1, 0.92, 1]} />
              </group>
              {[0, 1].map((k) => (
                <mesh key={k} ref={(el) => void (arms.current[i * 2 + k] = el)} geometry={armGeo} material={armMat} castShadow />
              ))}
              <mesh ref={(el) => void (shafts.current[i] = el)} geometry={shaftGeo} material={armMat} />
            </group>
          ))}
          {/* Faros: solo luz real proyectada (sin conos falsos). */}
          {[-1, 1].map((s, i) => (
            <group key={s}>
              <primitive object={spotTargets[i]!} position={[s * 1.1, -0.9, 14]} />
              <spotLight
                ref={(el) => void (spots.current[i] = el)}
                position={[s * 0.64, 0.48, 2.12]}
                target={spotTargets[i]}
                angle={0.5}
                penumbra={0.85}
                distance={48}
                decay={1.5}
                intensity={0}
                color="#fff1d6"
              />
            </group>
          ))}
          {/* Luces traseras: reflejo rojo real detrás del coche. */}
          {/* Una sola luz centrada: cada luz extra encarece todos los materiales. */}
          {quality !== "low" && [0].map((x, i) => (
            <pointLight key={x} ref={(el) => void (tailLights.current[i] = el)} position={[x, 0.3, -2.85]} color="#ff2030" intensity={0} distance={6} decay={1.8} />
          ))}
          {/* Underglow: luz bajo el chasis, tira emisiva y resplandor en el suelo. */}
          {quality === "high" && <pointLight ref={underLight} position={[0, -0.32, 0]} color="#00e5ff" intensity={0} distance={6} decay={1.6} />}
          <mesh ref={underStrip} position={[0, -0.17, 0]} rotation-x={Math.PI / 2} visible={false}>
            <planeGeometry args={[1.6, 3.5]} />
            <meshBasicMaterial color="#00e5ff" toneMapped={false} />
          </mesh>
          <mesh ref={underGlow} position={[0, -0.6, 0]} rotation-x={-Math.PI / 2} visible={false} renderOrder={1}>
            <planeGeometry args={[5.5, 7.5]} />
            <meshBasicMaterial map={glowTex} color="#00e5ff" transparent opacity={0.9} blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
          </mesh>
          {WHEELS.map((_, i) => (
            <Wheel key={i} m={m} rim={cfg.rim} ref={(el) => void (wheelRefs.current[i] = el)} />
          ))}
        </group>
      </RigidBody>
    </>
  );
}
