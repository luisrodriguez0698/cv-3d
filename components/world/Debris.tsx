"use client";

import { useEffect, useMemo } from "react";
import { RigidBody } from "@react-three/rapier";
import { Euler, Quaternion } from "three";
import { useWorld, type DebrisItem } from "@/store/useWorld";

function Piece({ item }: { item: DebrisItem }) {
  const removeDebris = useWorld((s) => s.removeDebris);
  const rotation = useMemo(() => {
    const e = new Euler().setFromQuaternion(new Quaternion(...item.quaternion));
    return [e.x, e.y, e.z] as [number, number, number];
  }, [item.quaternion]);

  useEffect(() => {
    if (item.ttl <= 0) return;
    const id = window.setTimeout(() => removeDebris(item.id), item.ttl * 1000);
    return () => window.clearTimeout(id);
  }, [item.id, item.ttl, removeDebris]);

  return (
    <RigidBody
      colliders={item.collider}
      position={item.position}
      rotation={rotation}
      linearVelocity={item.linvel}
      angularVelocity={item.angvel}
      mass={item.mass}
      friction={0.8}
      restitution={0.15}
      linearDamping={0.3}
      angularDamping={0.4}
    >
      <primitive object={item.object} />
    </RigidBody>
  );
}

/** Piezas sueltas con física (dentro de <Physics>). */
export default function Debris() {
  const debris = useWorld((s) => s.debris);
  return (
    <>
      {debris.map((d) => (
        <Piece key={d.id} item={d} />
      ))}
    </>
  );
}
