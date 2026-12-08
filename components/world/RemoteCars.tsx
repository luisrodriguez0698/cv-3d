"use client";

import { forwardRef, useEffect, useMemo, useRef } from "react";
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
import { raceClock, useRace } from "@/lib/race";
import { VEHICLES, decodeCar } from "@/lib/garage";
import { useSettings } from "@/lib/settings";
import { remoteByHandle, remoteMotion } from "@/lib/carHits";
import { updateVoiceSpatial } from "@/lib/voice";
import { applyCarColors, CarBody, WHEEL_RADIUS, WHEEL_Z, Wheel, buildCarMaterials, type DentRefs, type GlassRefs, type PartRefs } from "./car/CarModel";

/**
 * Coches de los demás jugadores de la sala. Se dibujan con un pequeño retraso (INTERP_DELAY) para
 * interpolar entre los dos últimos estados recibidos y que se muevan suaves aunque lleguen a saltos.
 * Son cuerpos cinemáticos: se puede chocar contra ellos. También envía el estado del coche propio.
 */

/** Envíos por segundo del estado propio (al estar parado, uno por segundo). */
const SEND_HZ = 12;
const INTERP_DELAY = 140;
const WHEELS: [number, number, number][] = [
  [-0.96, 0.28, WHEEL_Z.front],
  [0.96, 0.28, WHEEL_Z.front],
  [-0.96, 0.28, WHEEL_Z.rear],
  [0.96, 0.28, WHEEL_Z.rear],
];
/** Hundimiento visual de la suspensión (las ruedas remotas no tienen física). */
const SUSP = 0.42;

export const FLAG = { lights: 1, braking: 2, blinkL: 4, blinkR: 8, destroyed: 16, horn: 32, engine: 64 } as const;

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
      (game.engineOn && !carState.destroyed ? FLAG.engine : 0);
    const d = [r2(p.x), r2(p.y), r2(p.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w), Math.round(carState.speed * 10) / 10, r2(carState.steer), flags, r2(drivetrain.rpm ?? 0), useMP.getState().ping ?? 0];
    // Parado y sin cambios: basta con un envío por segundo (ahorra mensajes del plan gratuito).
    const same = last.current.length === d.length && d.every((v, i) => v === last.current[i]);
    if (same && idle.current < 1) return;
    idle.current = 0;
    last.current = d;
    sendState(d);
  });
  return null;
}

function nameTexture(name: string, color: string) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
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
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

/** Nombre del jugador flotando sobre su coche (siempre legible, sin perspectiva rara). */
const NameTag = forwardRef<Sprite, { name: string; color: string }>(function NameTag({ name, color }, ref) {
  const mat = useMemo(() => new SpriteMaterial({ map: nameTexture(name, color), depthTest: false, transparent: true, toneMapped: false }), [name, color]);
  useEffect(() => () => {
    mat.map?.dispose();
    mat.dispose();
  }, [mat]);
  return <sprite ref={ref} material={mat} position={[0, 3.3, 0]} scale={[3.6, 0.9, 1]} renderOrder={10} />;
});

const glowGeo = new PlaneGeometry(1, 1);
const _a = new Vector3();
const _b = new Vector3();
const _qa = new Quaternion();
const _qb = new Quaternion();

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
  const glowMats = useMemo(
    () => ({
      head: new MeshBasicMaterial({ map: glowTexture(), color: "#fff1d6", transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, toneMapped: false }),
      tail: new MeshBasicMaterial({ map: glowTexture(), color: "#ff2236", transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, toneMapped: false }),
      pool: new MeshBasicMaterial({ map: glowTexture(), color: "#fff1d6", transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, toneMapped: false }),
    }),
    [],
  );
  const sound = useRef<RemoteCarSound | null>(null);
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
    // Interpolación entre los dos estados que rodean "ahora - retraso".
    const t = performance.now() - INTERP_DELAY;
    let a = buf[0]!;
    let b = buf[buf.length - 1]!;
    for (let i = buf.length - 1; i > 0; i--) {
      if (buf[i - 1]!.at <= t) {
        a = buf[i - 1]!;
        b = buf[i]!;
        break;
      }
    }
    const k = b.at > a.at ? Math.min(1, Math.max(0, (t - a.at) / (b.at - a.at))) : 1;
    const da = a.d;
    const db = b.d;
    _a.set(da[0]!, da[1]!, da[2]!);
    _b.set(db[0]!, db[1]!, db[2]!);
    const jump = _a.distanceToSquared(_b) > 400; // teletransporte: sin deslizarse por el mapa
    pos.copy(jump ? _b : _a.lerp(_b, k));
    _qa.set(da[3]!, da[4]!, da[5]!, da[6]!).normalize();
    _qb.set(db[3]!, db[4]!, db[5]!, db[6]!).normalize();
    quat.copy(jump ? _qb : _qa.slerp(_qb, k));
    const speed = db[7] ?? 0;
    const steer = db[8] ?? 0;
    const flags = db[9] ?? 0;

    // Fantasma mientras estén encimados (o si alguien se teletransporta); sólido al separarse.
    const localJump = lastLocal.distanceToSquared(carState.position) > 400;
    lastLocal.copy(carState.position);
    const gap = pos.distanceTo(carState.position);
    if (jump || localJump) ghost.current = true;
    else if (ghost.current && gap > 7) ghost.current = false;
    // Carrera: fantasmas en la parrilla, los primeros segundos y, si así se eligió, toda la carrera.
    const race = useRace.getState();
    const raceGhost = race.stage === "loading" || race.stage === "countdown" || (race.stage === "running" && (race.config.ghost || raceClock.time < 5));
    const col = collider.current;
    const want = ghost.current || raceGhost;
    if (col && col.isSensor() !== want) col.setSensor(want);
    if (v) v.userData.ghost = want;

    const rb = body.current;
    // Velocidad estimada (de los dos últimos estados) y peso: para los choques entre jugadores.
    const span = (b.at - a.at) / 1000;
    const mot = remoteMotion.get(player.id);
    const vx = span > 0.02 && !jump ? (db[0]! - da[0]!) / span : (mot?.vx ?? 0);
    const vz = span > 0.02 && !jump ? (db[2]! - da[2]!) / span : (mot?.vz ?? 0);
    remoteMotion.set(player.id, { x: pos.x, y: pos.y, z: pos.z, vx, vz, mass: VEHICLES[cfg.type].tuning.chassisMass ?? 150 });
    if (rb && !remoteByHandle.has(rb.handle)) remoteByHandle.set(rb.handle, player.id);
    if (rb) {
      rb.setNextKinematicTranslation(pos);
      rb.setNextKinematicRotation(quat);
    }
    // Lejos (o sin datos recientes) no se dibuja.
    const far = pos.distanceTo(carState.position) > 320;
    const stale = performance.now() - b.at > 6000;
    if (v) v.visible = !far && !stale;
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
      <NameTag ref={tag} name={player.name} color={player.color} />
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
