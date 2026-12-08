"use client";

import { forwardRef, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody, type RapierCollider, type RapierRigidBody } from "@react-three/rapier";
import { CanvasTexture, Group, Quaternion, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from "three";
import { carState } from "@/lib/carState";
import { remote, sendState, useMP, type RemotePlayer } from "@/lib/multiplayer";
import { useGame } from "@/store/useGame";
import { CarBody, WHEEL_RADIUS, WHEEL_Z, Wheel, buildCarMaterials, type DentRefs, type GlassRefs, type PartRefs } from "./car/CarModel";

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

export const FLAG = { lights: 1, braking: 2, blinkL: 4, blinkR: 8, destroyed: 16 } as const;

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Envía el estado del coche propio a la sala. */
function StateSender() {
  const acc = useRef(0);
  const idle = useRef(0);
  const last = useRef<number[]>([]);
  useFrame((_, dt) => {
    if (useMP.getState().status !== "online") return;
    acc.current += dt;
    idle.current += dt;
    if (acc.current < 1 / SEND_HZ) return;
    acc.current = 0;
    const p = carState.position;
    const q = carState.quaternion;
    const game = useGame.getState();
    const flags =
      (game.lightsOn ? FLAG.lights : 0) | (carState.braking ? FLAG.braking : 0) | (carState.blinkL ? FLAG.blinkL : 0) | (carState.blinkR ? FLAG.blinkR : 0) | (carState.destroyed ? FLAG.destroyed : 0);
    const d = [r2(p.x), r2(p.y), r2(p.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w), Math.round(carState.speed * 10) / 10, r2(carState.steer), flags];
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

const _a = new Vector3();
const _b = new Vector3();
const _qa = new Quaternion();
const _qb = new Quaternion();

function RemoteCar({ player }: { player: RemotePlayer }) {
  const m = useMemo(() => buildCarMaterials(player.color, false), [player.color]);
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
    const col = collider.current;
    if (col && col.isSensor() !== ghost.current) col.setSensor(ghost.current);

    const rb = body.current;
    if (rb) {
      rb.setNextKinematicTranslation(pos);
      rb.setNextKinematicRotation(quat);
    }
    // Lejos (o sin datos recientes) no se dibuja.
    const far = pos.distanceTo(carState.position) > 320;
    const stale = performance.now() - b.at > 6000;
    if (v) v.visible = !far && !stale;
    if (tag.current) tag.current.visible = !far && !stale && pos.distanceTo(carState.position) > 4;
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
    void state;
  });

  return (
    <RigidBody ref={body} type="kinematicPosition" colliders={false} name="remote-car" position={[0, -200, 0]}>
      <CuboidCollider ref={collider} args={[1.0, 0.75, 2.05]} position={[0, 0.7, 0]} friction={0.4} restitution={0.15} sensor />
      <group ref={visual} visible={false}>
        <CarBody m={m} parts={refs.parts} dents={refs.dents} glass={refs.glass} mirror={false} />
        {WHEELS.map((w, i) => (
          <group key={i} position={[w[0], w[1] - SUSP, w[2]]}>
            <Wheel m={m} ref={(el) => void (wheels.current[i] = el)} />
          </group>
        ))}
      </group>
      <NameTag ref={tag} name={player.name} color={player.color} />
    </RigidBody>
  );
}

export default function RemoteCars() {
  const players = useMP((s) => s.players);
  const online = useMP((s) => s.status === "online");
  return (
    <>
      {online && <StateSender />}
      {players.map((p) => (
        <RemoteCar key={p.id} player={p} />
      ))}
    </>
  );
}
