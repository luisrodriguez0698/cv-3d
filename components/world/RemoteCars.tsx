"use client";

import { setGhostLook } from "@/lib/ghostLook";
import { forwardRef, useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody, type RapierCollider, type RapierRigidBody } from "@react-three/rapier";
import { AdditiveBlending, CanvasTexture, Group, MeshBasicMaterial, Object3D, PlaneGeometry, Quaternion, SpotLight, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from "three";
import { gameAudio, type RemoteCarSound } from "@/lib/audio";
import { glowTexture } from "@/lib/canvasTexture";
import { envState } from "@/lib/environment";
import { hornPressed } from "@/lib/input";
import { drivetrain } from "@/lib/drivetrain";
import { carState } from "@/lib/carState";
import { remote, sendState, useMP, type RemotePlayer } from "@/lib/multiplayer";
import { useGame } from "@/store/useGame";
import { raceClock, useNoHealth, useRace } from "@/lib/race";
import { VEHICLES, decodeCar } from "@/lib/garage";
import { useSettings } from "@/lib/settings";
import { remoteByHandle, remoteKick, remoteMotion } from "@/lib/carHits";
import { updateVoiceSpatial } from "@/lib/voice";
import { emitParticles } from "./fx/Particles";
import { applyCarColors, CarBody, WHEEL_RADIUS, WHEEL_Z, Wheel, buildCarMaterials, type DentRefs, type GlassRefs, type PartRefs } from "./car/CarModel";

/**
 * Coches de los demás jugadores de la sala. Se dibujan donde están AHORA (predicción): último estado
 * recibido + su velocidad × lo que tardó en llegar (latencia). Así, al chocar, el coche está de verdad
 * donde lo ves (antes se dibujaba ~0.3 s en el pasado y el golpe llegaba "desde lejos" y tarde).
 * Cuando llega un estado nuevo, el error de la predicción se corrige suave en ~0.1 s.
 * Son cuerpos cinemáticos: se puede chocar contra ellos. También envía el estado del coche propio.
 */

/** Envíos por segundo del estado propio (al estar parado, uno por segundo). Con la predicción, 12 bastan. */
const SEND_HZ = 12;
/** Máximo que se predice hacia delante (s): más allá, mejor esperar al siguiente estado. */
const MAX_PREDICT = 0.35;
/** Tiempo (s) en que se absorbe el error al llegar un estado nuevo. */
const SMOOTH = 0.1;
const WHEELS: [number, number, number][] = [
  [-0.96, 0.28, WHEEL_Z.front],
  [0.96, 0.28, WHEEL_Z.front],
  [-0.96, 0.28, WHEEL_Z.rear],
  [0.96, 0.28, WHEEL_Z.rear],
];
/** Hundimiento visual de la suspensión (las ruedas remotas no tienen física). */
const SUSP = 0.42;

export const FLAG = { lights: 1, braking: 2, blinkL: 4, blinkR: 8, destroyed: 16, horn: 32, engine: 64 } as const;
/** La vida del coche (0..100) va en los bits altos de las banderas (el servidor acepta solo 12 números). */
const HEALTH_SHIFT = 7;
/** Bit de "recién reaparecido" (protegido): por encima de la vida, que ocupa 7 bits. */
const SPAWN_BIT = 1 << 14;
/** Distancia entre centros a la que dos coches ya no se tocan (tras un choque vuelven a ser sólidos). */
const HIT_SEPARATE = 4.6;
/** Vida de un coche ajeno según sus banderas (las versiones viejas no la mandan: se toma como entero). */
const healthOf = (flags: number) => (flags >= 1 << HEALTH_SHIFT ? ((flags >> HEALTH_SHIFT) & 127) - 1 : 100);
const ENGINE_LOCAL = new Vector3(0, 0.75, 1.3);

/** Dónde está cada coche ajeno y si lleva los faros encendidos (para el reparto de luces reales). */
const lit = new Map<string, { obj: Object3D; on: boolean; dist: number }>();

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Envía el estado del coche propio a la sala. */
function StateSender() {
  const acc = useRef(0);
  const idle = useRef(0);
  const last = useRef<number[]>([]);
  const lastHorn = useRef(false);
  useFrame((_, dt) => {
    if (useMP.getState().status !== "online") return;
    acc.current += dt;
    idle.current += dt;
    // El claxon no espera al siguiente envío (si no, un toque corto ni se oiría).
    const hornNow = hornPressed();
    const hornChanged = hornNow !== lastHorn.current;
    lastHorn.current = hornNow;
    if (acc.current < 1 / SEND_HZ && !hornChanged) return;
    acc.current = 0;
    const p = carState.position;
    const q = carState.quaternion;
    const game = useGame.getState();
    const flags =
      (game.lightsOn ? FLAG.lights : 0) | (carState.braking ? FLAG.braking : 0) | (carState.blinkL ? FLAG.blinkL : 0) | (carState.blinkR ? FLAG.blinkR : 0) | (carState.destroyed ? FLAG.destroyed : 0) |
      (hornPressed() && !carState.destroyed ? FLAG.horn : 0) |
      (game.engineOn && !carState.destroyed ? FLAG.engine : 0) |
      // Vida +1 (1..101) para distinguir "0 de vida" de "versión vieja sin vida".
      ((Math.max(0, Math.min(100, Math.round(carState.health))) + 1) << HEALTH_SHIFT) |
      (performance.now() < carState.spawnGhostUntil ? SPAWN_BIT : 0);
    const d = [r2(p.x), r2(p.y), r2(p.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w), Math.round(carState.speed * 10) / 10, r2(carState.steer), flags, r2(drivetrain.rpm ?? 0), useMP.getState().ping ?? 0];
    // (El servidor acepta hasta 12 números: la velocidad y el giro los estima quien recibe.)
    // Parado y sin cambios: basta con un envío por segundo (ahorra mensajes del plan gratuito).
    const same = last.current.length === d.length && d.every((v, i) => v === last.current[i]);
    if (same && idle.current < 1) return;
    idle.current = 0;
    last.current = d;
    sendState(d);
  });
  return null;
}

function nameTexture(name: string, color: string, health: number) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 80;
  const ctx = c.getContext("2d")!;
  ctx.font = "700 30px Fredoka, system-ui, sans-serif";
  const w = Math.min(244, ctx.measureText(name).width + 40);
  const x = (256 - w) / 2;
  ctx.fillStyle = "rgba(26,22,36,0.78)";
  ctx.beginPath();
  ctx.roundRect(x, 8, w, 48, 24);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x + 22, 32, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(name, x + 36, 33, w - 44);
  // Barra de vida bajo el nombre (verde → ámbar → rojo), como en los juegos (no en "solo empujones": vida < 0).
  if (health < 0) {
    const tex = new CanvasTexture(c);
    tex.colorSpace = SRGBColorSpace;
    return tex;
  }
  const bw = 150;
  const bx = (256 - bw) / 2;
  ctx.fillStyle = "rgba(26,22,36,0.78)";
  ctx.beginPath();
  ctx.roundRect(bx - 3, 61, bw + 6, 14, 7);
  ctx.fill();
  ctx.fillStyle = health > 60 ? "#22c38e" : health > 25 ? "#ffb020" : "#ff4a4a";
  ctx.beginPath();
  ctx.roundRect(bx, 64, Math.max(4, (bw * health) / 100), 8, 4);
  ctx.fill();
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

/** Nombre del jugador flotando sobre su coche (siempre legible, sin perspectiva rara). */
const NameTag = forwardRef<Sprite, { name: string; color: string; health: number }>(function NameTag({ name, color, health }, ref) {
  const mat = useMemo(() => new SpriteMaterial({ map: nameTexture(name, color, health), depthTest: false, transparent: true, toneMapped: false }), [name, color, health]);
  useEffect(() => () => {
    mat.map?.dispose();
    mat.dispose();
  }, [mat]);
  return <sprite ref={ref} material={mat} position={[0, 3.4, 0]} scale={[3.6, 1.125, 1]} renderOrder={10} />;
});

const glowGeo = new PlaneGeometry(1, 1);
const _a = new Vector3();
const _b = new Vector3();
const _qa = new Quaternion();
const _qb = new Quaternion();
const _qSpin = new Quaternion();
const _target = new Vector3();
const _targetQ = new Quaternion();
const _qIdent = new Quaternion();
const _UP = new Vector3(0, 1, 0);
const _fwd = new Vector3();
const _eng = new Vector3();

function RemoteCar({ player }: { player: RemotePlayer }) {
  const cfg = useMemo(() => decodeCar(player.car), [player.car]);
  const m = useMemo(() => {
    const mats = buildCarMaterials(player.color, false);
    applyCarColors(mats, cfg);
    return mats;
  }, [player.color, cfg]);
  const refs = useMemo(() => ({ parts: {} as PartRefs, dents: [] as DentRefs, glass: { front: [], rear: [], left: [], right: [] } as GlassRefs }), []);
  const body = useRef<RapierRigidBody>(null);
  const visual = useRef<Group>(null);
  const tag = useRef<Sprite>(null);
  const wheels = useRef<(Group | null)[]>([]);
  const spin = useRef(0);
  const collider = useRef<RapierCollider>(null);
  /** "Fantasma" (sin colisión) al aparecer o teletransportarse, hasta separarse: nadie sale disparado. */
  const ghost = useRef(true);
  const lastLocal = useMemo(() => new Vector3(), []);
  const pos = useMemo(() => new Vector3(0, -200, 0), []);
  const quat = useMemo(() => new Quaternion(), []);
  /** Corrección pendiente (posición y giro) de la predicción anterior, que se desvanece sola. */
  const pred = useMemo(() => ({ at: -1, off: new Vector3(), rot: new Quaternion(), vx: 0, vy: 0, vz: 0, w: 0, shown: false }), []);
  /** Empujón local tras un choque: velocidad y giro extra que se frenan solos, y su desplazamiento acumulado. */
  const kick = useMemo(() => ({ vx: 0, vz: 0, w: 0, x: 0, z: 0, yaw: 0, ghostUntil: 0, settleAt: 0, hitGhost: false }), []);
  const glowMats = useMemo(
    () => ({
      head: new MeshBasicMaterial({ map: glowTexture(), color: "#fff1d6", transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, toneMapped: false }),
      tail: new MeshBasicMaterial({ map: glowTexture(), color: "#ff2236", transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, toneMapped: false }),
      pool: new MeshBasicMaterial({ map: glowTexture(), color: "#fff1d6", transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, toneMapped: false }),
    }),
    [],
  );
  const sound = useRef<RemoteCarSound | null>(null);
  /** Vida mostrada (en pasos de 5 %: la etiqueta se redibuja solo al cambiar de paso). */
  const [healthStep, setHealthStep] = useState(100);
  const noHealth = useNoHealth();
  const smokeAcc = useRef(0);
  useEffect(
    () => () => {
      sound.current?.dispose();
      sound.current = null;
      lit.delete(player.id);
      remoteMotion.delete(player.id);
      for (const [h, id] of remoteByHandle) if (id === player.id) remoteByHandle.delete(h);
      for (const g of Object.values(glowMats)) g.dispose();
    },
    [player.id, glowMats],
  );

  useEffect(
    () => () => {
      for (const mat of Object.values(m)) mat.dispose();
    },
    [m],
  );

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const buf = remote.get(player.id);
    const v = visual.current;
    if (!buf || buf.length === 0) {
      if (v) v.visible = false;
      return;
    }
    // Predicción: último estado + su velocidad × (lo que lleva aquí + lo que tardó en llegar).
    const now = performance.now();
    const b = buf[buf.length - 1]!;
    const a = buf.length > 1 ? buf[buf.length - 2]! : b;
    const da = a.d;
    const db = b.d;
    _a.set(da[0]!, da[1]!, da[2]!);
    _b.set(db[0]!, db[1]!, db[2]!);
    const jump = _a.distanceToSquared(_b) > 400; // teletransporte: sin deslizarse por el mapa
    const fresh = b.at !== pred.at;
    if (fresh) {
      // Velocidad y giro estimados con los dos últimos estados (d[12..15] por si algún día se mandan).
      // Base de ~150 ms (no solo los dos últimos): los paquetes llegan a veces amontonados y
      // con solo dos la velocidad saldría muy ruidosa.
      let o = buf.length - 2;
      while (o > 0 && b.at - buf[o]!.at < 150) o--;
      const ref = buf[Math.max(0, o)]!;
      const dr = ref.d;
      const span = (b.at - ref.at) / 1000;
      const est = span > 0.04 && !jump && (db[0]! - dr[0]!) ** 2 + (db[2]! - dr[2]!) ** 2 < 900;
      pred.vx = db[12] ?? (est ? (db[0]! - dr[0]!) / span : 0);
      pred.vy = db[13] ?? (est ? Math.max(-15, Math.min(15, (db[1]! - dr[1]!) / span)) : 0);
      pred.vz = db[14] ?? (est ? (db[2]! - dr[2]!) / span : 0);
      if (db[15] !== undefined) pred.w = db[15];
      else if (est) {
        _qa.set(dr[3]!, dr[4]!, dr[5]!, dr[6]!).normalize();
        _qb.set(db[3]!, db[4]!, db[5]!, db[6]!).normalize();
        const ya = Math.atan2(_fwd.set(0, 0, 1).applyQuaternion(_qa).x, _fwd.z);
        const yb = Math.atan2(_fwd.set(0, 0, 1).applyQuaternion(_qb).x, _fwd.z);
        let dy = yb - ya;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        pred.w = Math.max(-4, Math.min(4, dy / span));
      } else pred.w = 0;
    }
    // Latencia de su envío a mí ≈ (su ida y vuelta + la mía) / 4 (ambos pasan por el servidor).
    const myPing = useMP.getState().ping ?? 80;
    const oneWay = ((db[11] || myPing) + myPing) / 4000;
    const age = Math.min(MAX_PREDICT, (now - b.at) / 1000 + oneWay);
    _target.set(db[0]! + pred.vx * age, db[1]! + Math.max(-3, Math.min(3, pred.vy * age)), db[2]! + pred.vz * age);
    _targetQ.set(db[3]!, db[4]!, db[5]!, db[6]!).normalize();
    _qSpin.setFromAxisAngle(_UP, pred.w * age);
    _targetQ.premultiply(_qSpin);
    if (fresh) {
      // El error entre lo que se veía y la nueva predicción se absorbe poco a poco (sin tirones).
      if (jump || !pred.shown || pos.distanceToSquared(_target) > 64) {
        pred.off.set(0, 0, 0);
        pred.rot.identity();
      } else {
        pred.off.copy(pos).sub(_target);
        pred.rot.copy(quat).multiply(_qa.copy(_targetQ).invert());
      }
      pred.at = b.at;
      // Ya llegó su estado con el empujón de verdad: lo que quedaba del empujón local se absorbe en la
      // corrección suave de arriba (sin regresar hacia atrás y volver a salir, que se ve "trabado").
      if (kick.settleAt && now > kick.settleAt) {
        kick.vx = kick.vz = kick.w = kick.x = kick.z = kick.yaw = 0;
        kick.settleAt = 0;
      }
    }
    const decay = Math.exp(-dt / SMOOTH);
    pred.off.multiplyScalar(decay);
    pred.rot.slerp(_qIdent, 1 - decay);
    pos.copy(_target).add(pred.off);
    quat.copy(pred.rot).multiply(_targetQ).normalize();
    pred.shown = true;
    // Empujón de un choque mío: sale disparado ya en mi pantalla. Se frena en ~0.3 s y el desplazamiento
    // se desvanece en ~0.6 s (para entonces ya llegan sus estados con el empujón de verdad).
    const k = remoteKick.get(player.id);
    if (k) {
      remoteKick.delete(player.id);
      kick.vx += k.vx;
      kick.vz += k.vz;
      kick.w += k.w;
      kick.ghostUntil = k.ghostUntil;
      kick.hitGhost = true;
      // Cuándo llegará su estado ya empujado: mi aviso hasta él, su siguiente envío y de vuelta.
      kick.settleAt = now + oneWay * 2000 + 1000 / SEND_HZ + 60;
    }
    if (kick.vx !== 0 || kick.vz !== 0 || kick.x !== 0 || kick.z !== 0 || kick.w !== 0 || kick.yaw !== 0) {
      kick.x += kick.vx * dt;
      kick.z += kick.vz * dt;
      kick.yaw += kick.w * dt;
      const fv = Math.exp(-dt / 0.3);
      kick.vx *= fv;
      kick.vz *= fv;
      kick.w *= fv;
      // El desplazamiento se mantiene mientras esperamos su estado (si no, regresa y vuelve a salir);
      // si nunca llega (se desconectó), se desvanece despacio.
      const fo = kick.settleAt ? 1 : Math.exp(-dt / 0.6);
      kick.x *= fo;
      kick.z *= fo;
      kick.yaw *= fo;
      if (Math.abs(kick.vx) + Math.abs(kick.vz) + Math.abs(kick.x) + Math.abs(kick.z) + Math.abs(kick.w) + Math.abs(kick.yaw) < 0.01) kick.vx = kick.vz = kick.x = kick.z = kick.w = kick.yaw = 0;
      pos.x += kick.x;
      pos.z += kick.z;
      quat.premultiply(_qSpin.setFromAxisAngle(_UP, kick.yaw));
    }
    const speed = db[7] ?? 0;
    const steer = db[8] ?? 0;
    const flags = db[9] ?? 0;

    // Fantasma mientras estén encimados (o si alguien se teletransporta); sólido al separarse.
    const localJump = lastLocal.distanceToSquared(carState.position) > 400;
    lastLocal.copy(carState.position);
    const gap = pos.distanceTo(carState.position);
    // Recién reaparecido (él o yo): protegido unos segundos y, después, hasta dejar de estar encimados.
    const spawning = (flags & SPAWN_BIT) !== 0 || now < carState.spawnGhostUntil;
    if (jump || localJump || spawning) ghost.current = true;
    // Tras un choque, no vuelve a ser sólido mientras sigan encimados (si no, se traban a golpecitos).
    if (kick.hitGhost && now > kick.ghostUntil && gap > HIT_SEPARATE) kick.hitGhost = false;
    else if (ghost.current && gap > 7) ghost.current = false;
    // Carrera: fantasmas en la parrilla, los primeros segundos y, si así se eligió, toda la carrera.
    const race = useRace.getState();
    const raceGhost = race.stage === "loading" || race.stage === "countdown" || (race.stage === "running" && (race.config.ghost || raceClock.time < 5));
    const col = collider.current;
    // Justo después de un choque resuelto, no hace de muro (el rebote ya lo calculó lib/carHits).
    const want = ghost.current || raceGhost || now < kick.ghostUntil || kick.hitGhost;
    if (col && col.isSensor() !== want) col.setSensor(want);
    if (v) v.userData.ghost = want;

    const rb = body.current;
    // Velocidad, rumbo y peso: para los choques entre jugadores (lib/carHits).
    _fwd.set(0, 0, 1).applyQuaternion(quat);
    const stopped = now - b.at > 1500 && (db[7] ?? 0) === 0;
    remoteMotion.set(player.id, { x: pos.x, y: pos.y, z: pos.z, vx: stopped ? 0 : pred.vx, vz: stopped ? 0 : pred.vz, yaw: Math.atan2(_fwd.x, _fwd.z), mass: VEHICLES[cfg.type].tuning.chassisMass ?? 150 });
    if (rb && !remoteByHandle.has(rb.handle)) remoteByHandle.set(rb.handle, player.id);
    if (rb) {
      rb.setNextKinematicTranslation(pos);
      rb.setNextKinematicRotation(quat);
    }
    // Lejos (o sin datos recientes) no se dibuja.
    const far = pos.distanceTo(carState.position) > 320;
    const stale = now - b.at > 6000;
    if (v) {
      v.visible = !far && !stale;
      setGhostLook(v, (flags & SPAWN_BIT) !== 0 ? 0.4 + 0.12 * Math.sin(now / 110) : null);
    }
    if (tag.current) tag.current.visible = !far && !stale && pos.distanceTo(carState.position) > 4 && useSettings.getState().nameTags;
    const destroyedNow = (flags & FLAG.destroyed) !== 0;
    const lightsNow = (flags & FLAG.lights) !== 0 && !destroyedNow;
    // Sonido: motor y claxon desde su coche (si el audio del juego está encendido).
    if (gameAudio.started && (!sound.current || !sound.current.alive())) {
      sound.current?.dispose();
      sound.current = gameAudio.remoteCar();
    }
    sound.current?.update({ x: pos.x, y: pos.y, z: pos.z, speed, rpm: db[10] ?? 0, horn: (flags & FLAG.horn) !== 0 && !stale, running: (flags & FLAG.engine) !== 0 && !stale && !far });
    if (v) lit.set(player.id, { obj: v, on: lightsNow && v.visible, dist: pos.distanceTo(carState.position) });
    if (!v?.visible) return;

    // Daño: barra de vida en la etiqueta y humo gris → negro con fuego (igual que el coche propio).
    const h = destroyedNow ? 0 : Math.max(0, healthOf(flags));
    const step = Math.ceil(h / 5) * 5;
    if (step !== healthStep) setHealthStep(step);
    if (h < 60 && pos.distanceTo(carState.position) < 150) {
      smokeAcc.current += dt * (destroyedNow ? 30 : h < 25 ? 22 : 10);
      _eng.copy(ENGINE_LOCAL).applyQuaternion(quat).add(pos);
      const vx = remoteMotion.get(player.id)?.vx ?? 0;
      const vz = remoteMotion.get(player.id)?.vz ?? 0;
      while (smokeAcc.current >= 1) {
        smokeAcc.current -= 1;
        const dark = destroyedNow || h < 30;
        emitParticles({ kind: "smoke", position: _eng, velocity: { x: vx * 0.3, y: 2.2, z: vz * 0.3 }, speedJitter: 0.5, size: dark ? [0.45, 0.8] : [0.3, 0.55], life: [0.9, 1.6], grow: 2.5, color: dark ? "#3b3640" : "#b9b4ae" });
        if (h < 25 || destroyedNow) emitParticles({ kind: "fire", position: _eng, velocity: { x: 0, y: 2.5, z: 0 }, speedJitter: 0.6, size: [0.2, 0.38], life: [0.25, 0.5], grow: 0.8, color: "#ff9a3c" });
      }
    } else smokeAcc.current = 0;

    spin.current += (speed / WHEEL_RADIUS) * dt;
    wheels.current.forEach((w, i) => {
      if (!w) return;
      w.rotation.y = i < 2 ? steer * 0.5 : 0;
      const s = w.children[0];
      if (s) s.rotation.x = spin.current;
    });
    const destroyed = (flags & FLAG.destroyed) !== 0;
    const lights = (flags & FLAG.lights) !== 0 && !destroyed;
    m.headlight.emissiveIntensity = destroyed ? 0 : lights ? 7 : 0.35;
    m.taillight.emissiveIntensity = destroyed ? 0.2 : flags & FLAG.braking ? 2.6 : lights ? 1.5 : 0.6;
    m.blinkL.emissiveIntensity = flags & FLAG.blinkL ? 2 : 0.25;
    m.blinkR.emissiveIntensity = flags & FLAG.blinkR ? 2 : 0.25;
    m.reverse.emissiveIntensity = !destroyed && speed < -0.4 ? 3.5 : 0;
    // Destello de faros y calaveras + mancha de luz en el suelo (más visibles de noche).
    const night = envState.night;
    glowMats.head.opacity = lights ? 0.55 + night * 0.4 : 0;
    glowMats.pool.opacity = lights ? 0.08 + night * 0.32 : 0;
    glowMats.tail.opacity = destroyed ? 0 : flags & FLAG.braking ? 0.7 : lights ? 0.3 : 0;
    void state;
  });

  return (
    <RigidBody ref={body} type="kinematicPosition" colliders={false} name="remote-car" position={[0, -200, 0]}>
      <CuboidCollider ref={collider} args={[1.0, 0.75, 2.05]} position={[0, 0.7, 0]} friction={0.4} restitution={0.15} sensor />
      <group ref={visual} visible={false}>
        <CarBody key={cfg.type} m={m} parts={refs.parts} dents={refs.dents} glass={refs.glass} mirror={false} cfg={cfg} />
        {[-0.64, 0.64].map((x) => (
          <mesh key={x} geometry={glowGeo} material={glowMats.head} position={[x, 0.48, 2.16]} scale={1.5} renderOrder={2} />
        ))}
        {[-0.8, 0.8].map((x) => (
          <mesh key={x} geometry={glowGeo} material={glowMats.tail} position={[x, 0.56, -2.1]} rotation-y={Math.PI} scale={0.7} renderOrder={2} />
        ))}
        <mesh geometry={glowGeo} material={glowMats.pool} position={[0, -0.55, 9]} rotation-x={-Math.PI / 2} scale={[7, 14, 1]} renderOrder={1} />
        {WHEELS.map((w, i) => (
          <group key={i} position={[w[0], w[1] - SUSP, w[2]]}>
            <Wheel m={m} rim={cfg.rim} ref={(el) => void (wheels.current[i] = el)} />
          </group>
        ))}
      </group>
      <NameTag ref={tag} name={player.name} color={player.color} health={noHealth ? -1 : healthStep} />
    </RigidBody>
  );
}

const camFwd = new Vector3();
/** El oído es la cámara: así la voz suena del lado donde está el coche de quien habla. */
function VoiceSpatial() {
  useFrame(({ camera }) => {
    camera.getWorldDirection(camFwd);
    updateVoiceSpatial({ x: camera.position.x, y: camera.position.y, z: camera.position.z, fx: camFwd.x, fy: camFwd.y, fz: camFwd.z });
    gameAudio.setListener(camera.position.x, camera.position.y, camera.position.z, camFwd.x, camFwd.y, camFwd.z);
  });
  return null;
}

/**
 * Faros reales de los demás: dos luces fijas que se reparten entre los coches ajenos más cercanos
 * con los faros encendidos (siempre son las mismas dos luces, así no se recompilan los materiales).
 */
const POOL = 2;
const _lp = new Vector3();
const _lq = new Quaternion();
function RemoteHeadlights() {
  const spots = useMemo(
    () =>
      Array.from({ length: POOL }, () => {
        const s = new SpotLight("#fff1d6", 0, 46, 0.55, 0.85, 1.5);
        s.castShadow = false;
        return s;
      }),
    [],
  );
  useFrame(() => {
    const near = [...lit.values()].filter((c) => c.on && c.dist < 140).sort((a, b) => a.dist - b.dist);
    spots.forEach((s, i) => {
      const c = near[i];
      if (!c) {
        s.intensity = 0;
        return;
      }
      c.obj.getWorldPosition(_lp);
      c.obj.getWorldQuaternion(_lq);
      s.position.copy(_lp).add(_a.set(0, 0.6, 2.1).applyQuaternion(_lq));
      s.target.position.copy(_lp).add(_b.set(0, -0.9, 14).applyQuaternion(_lq));
      s.target.updateMatrixWorld();
      s.intensity = 150 + envState.night * 80;
    });
  });
  return (
    <>
      {spots.map((s, i) => (
        <group key={i}>
          <primitive object={s} />
          <primitive object={s.target} />
        </group>
      ))}
    </>
  );
}

export default function RemoteCars() {
  const players = useMP((s) => s.players);
  const online = useMP((s) => s.status === "online");
  const quality = useGame((s) => s.quality);
  return (
    <>
      {online && <StateSender />}
      {online && <VoiceSpatial />}
      {/* Siempre montadas (aunque no haya sala): si aparecieran al conectarse, cambiaría el número de
          luces y se recompilarían todos los materiales (tirón). En calidad baja no hay. */}
      {quality !== "low" && <RemoteHeadlights />}
      {players.map((p) => (
        <RemoteCar key={p.id} player={p} />
      ))}
    </>
  );
}
