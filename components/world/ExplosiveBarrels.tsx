"use client";

import { useEffect, useRef } from "react";
import { CylinderCollider, RigidBody, useRapier, type CollisionEnterPayload, type RapierRigidBody } from "@react-three/rapier";
import { CylinderGeometry, MeshStandardMaterial } from "three";
import { EXPLOSIVE_BARRELS } from "@/lib/world";
import { useWorld } from "@/store/useWorld";
import { explode } from "./fx/explode";
import { registerBreaker, shareBreak } from "@/lib/worldSync";

const bodyGeo = new CylinderGeometry(0.42, 0.42, 1.05, 14);
const ringGeo = new CylinderGeometry(0.44, 0.44, 0.1, 14);
const bodyMat = new MeshStandardMaterial({ color: "#e0242f", roughness: 0.4, metalness: 0.35 });
const ringMat = new MeshStandardMaterial({ color: "#ffd23f", emissive: "#ffb020", emissiveIntensity: 0.6, roughness: 0.5 });

/** Velocidad relativa (m/s) a partir de la cual un golpe hace estallar un barril. */
const TRIGGER_SPEED = 5;

/**
 * Barriles explosivos: estallan al golpearlos fuerte (coche, escombros u otra explosión),
 * empujan todo alrededor y pueden encadenarse.
 */
export default function ExplosiveBarrels() {
  const { world } = useRapier();
  const exploded = useWorld((s) => s.explodedBarrels);
  const bodies = useRef<(RapierRigidBody | null)[]>([]);

  const detonate = (i: number, delayMs = 0) => {
    const fire = () => {
      const b = bodies.current[i];
      if (!b || !useWorld.getState().explodeBarrel(i)) return;
      shareBreak("barrel", i, 0, 0, 1);
      const p = b.translation();
      explode(world, p, { radius: 10, force: 15, carDamage: 45, ignoreHandle: b.handle });
      // Reacción en cadena con los barriles cercanos.
      bodies.current.forEach((other, j) => {
        if (!other || j === i || useWorld.getState().explodedBarrels.has(j)) return;
        const q = other.translation();
        if (Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < 6) detonate(j, 180 + Math.random() * 220);
      });
    };
    if (delayMs > 0) window.setTimeout(fire, delayMs);
    else fire();
  };

  // Barril que estalló en la pantalla de otro jugador: aquí también (speed 0 = solo quitarlo).
  useEffect(
    () =>
      registerBreaker("barrel", (i, _dx, _dz, speed) => {
        if (speed > 0) detonate(i);
        else useWorld.getState().explodeBarrel(i);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [world],
  );

  const onHit = (i: number) => (payload: CollisionEnterPayload) => {
    const self = bodies.current[i];
    const other = payload.other.rigidBody;
    if (!self) return;
    const a = self.linvel();
    const b = other?.linvel() ?? { x: 0, y: 0, z: 0 };
    const rel = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    if (rel > TRIGGER_SPEED) detonate(i, 60);
  };

  return (
    <>
      {EXPLOSIVE_BARRELS.map((p, i) =>
        exploded.has(i) ? null : (
          <RigidBody key={i} ref={(el) => void (bodies.current[i] = el)} position={[p[0], 0.56, p[1]]} colliders={false} onCollisionEnter={onHit(i)}>
            <CylinderCollider args={[0.525, 0.42]} mass={10} friction={0.6} />
            <mesh geometry={bodyGeo} material={bodyMat} castShadow receiveShadow />
            <mesh geometry={ringGeo} material={ringMat} position={[0, 0.3, 0]} />
            <mesh geometry={ringGeo} material={ringMat} position={[0, -0.3, 0]} />
          </RigidBody>
        ),
      )}
    </>
  );
}
