import type { useRapier } from "@react-three/rapier";
import { emitParticles } from "./Particles";
import { carState } from "@/lib/carState";
import { externalHit, flashState } from "@/lib/fxState";
import { gameAudio } from "@/lib/audio";

type World = ReturnType<typeof useRapier>["world"];


export interface ExplodeOptions {
  radius?: number;
  /** Cambio de velocidad máximo (m/s) en el centro. */
  force?: number;
  /** Daño máximo al coche si está en el centro. */
  carDamage?: number;
  /** Cuerpo que explota (no se empuja a sí mismo). */
  ignoreHandle?: number;
}

/** Explosión: partículas, destello, empuje radial a todo lo dinámico y daño al coche. */
export function explode(world: World, center: { x: number; y: number; z: number }, o: ExplodeOptions = {}) {
  const radius = o.radius ?? 9;
  const force = o.force ?? 14;

  emitParticles({ kind: "fire", position: center, count: 60, spread: 1, velocity: { x: 0, y: 4, z: 0 }, speedJitter: 6, gravity: 2, size: [0.2, 0.5], life: [0.3, 0.8], grow: 1.4, color: "#ffc35a" });
  emitParticles({ kind: "smoke", position: center, count: 30, spread: 1.5, velocity: { x: 0, y: 3.5, z: 0 }, speedJitter: 2.5, size: [0.7, 1.4], life: [1.4, 2.6], grow: 2.4, color: "#2e2a31" });
  emitParticles({ kind: "fire", position: center, count: 30, speedJitter: 9, velocity: { x: 0, y: 6, z: 0 }, gravity: 14, size: [0.05, 0.12], life: [0.5, 1], grow: 0.2, color: "#ffe39a" });

  flashState.position.set(center.x, center.y + 1, center.z);
  flashState.intensity = 1;

  // Empuje radial (proporcional a la masa: todos salen volando por igual).
  world.bodies.forEach((b) => {
    if (!b.isDynamic() || b.handle === o.ignoreHandle) return;
    const p = b.translation();
    const dx = p.x - center.x;
    const dy = p.y - center.y;
    const dz = p.z - center.z;
    const d = Math.hypot(dx, dy, dz);
    if (d > radius) return;
    const k = (1 - d / radius) * force * b.mass();
    const inv = 1 / Math.max(d, 0.5);
    b.applyImpulse({ x: dx * inv * k, y: (Math.max(dy, 0) * inv + 0.8) * k, z: dz * inv * k }, true);
    b.applyTorqueImpulse({ x: (Math.random() - 0.5) * k * 0.3, y: (Math.random() - 0.5) * k * 0.3, z: (Math.random() - 0.5) * k * 0.3 }, true);
  });

  // Daño, temblor y sonido según la distancia al coche.
  const dCar = carState.position.distanceTo(flashState.position);
  gameAudio.explosion(dCar);
  carState.shake = Math.max(carState.shake, Math.max(0, 1.2 - dCar / 40));
  if (o.carDamage && dCar < radius) {
    externalHit.amount += o.carDamage * (1 - dCar / radius);
    externalHit.from.set(center.x, center.y, center.z);
  }
}
