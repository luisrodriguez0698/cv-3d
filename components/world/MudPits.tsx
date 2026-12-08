"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { BufferAttribute, CanvasTexture, MeshStandardMaterial, RingGeometry } from "three";
import { carState } from "@/lib/carState";
import { gameAudio } from "@/lib/audio";
import { input } from "@/lib/input";
import { heightAt } from "@/lib/terrain";
import { MUD_PITS, mudAt } from "@/lib/world";
import { useGame } from "@/store/useGame";
import { emitParticles } from "./fx/Particles";

/** Textura del charco: lodo brillante con borde que se funde con la tierra (alpha). */
function puddleTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 10, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.55, "rgba(255,255,255,0.95)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  // Grumos y huellas más secos.
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 30 + rnd() * 30;
    g.fillStyle = `rgba(0,0,0,${0.3 + rnd() * 0.5})`;
    g.beginPath();
    g.arc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 3 + rnd() * 7, 0, Math.PI * 2);
    g.fill();
  }
  return new CanvasTexture(c);
}

/**
 * Lodazales: charco de lodo brillante que sigue el hundimiento del terreno, salpicaduras de
 * barro al pasar, chapoteo y un aviso si uno se atasca en 2H.
 */
export default function MudPits() {
  const material = useMemo(
    () => new MeshStandardMaterial({ color: "#4a3420", roughness: 0.18, metalness: 0.05, alphaMap: puddleTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    [],
  );
  const geos = useMemo(
    () =>
      MUD_PITS.map((p) => {
        // Disco con anillos concéntricos para que siga bien la forma del hoyo.
        const g = new RingGeometry(0.001, p.radius * 0.85, 28, 8).rotateX(-Math.PI / 2);
        const pos = g.getAttribute("position") as BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i) + p.position[0];
          const z = pos.getZ(i) + p.position[1];
          pos.setY(i, heightAt(x, z) + 0.05);
        }
        g.computeVertexNormals();
        return g;
      }),
    [],
  );
  const st = useRef({ t: 0, stuck: 0, was: false, hinted: false });

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const s = st.current;
    const mud = carState.mud;
    const speed = Math.abs(carState.speed);
    const throttle = Math.abs(input.throttle);
    if (mud > 0.15) {
      if (!s.was && speed > 3) gameAudio.splash(Math.min(0.7, speed / 18));
      s.was = true;
      // Barro que salta de las llantas (más si patinan).
      s.t -= dt;
      const spinning = throttle > 0.1 && speed < 3;
      if ((speed > 1.2 || spinning) && s.t <= 0) {
        s.t = 0.07;
        const k = Math.min(1, (spinning ? 8 : speed) / 12) * mud;
        for (const w of carState.rearWheels) {
          emitParticles({
            kind: "fire",
            position: { x: w.x, y: w.y - 0.25, z: w.z },
            count: 2 + Math.round(k * 4),
            velocity: { x: -carState.velocity.x * 0.2, y: 2.6, z: -carState.velocity.z * 0.2 },
            speedJitter: 1.6,
            gravity: 12,
            size: [0.06, 0.14],
            life: [0.4, 0.8],
            grow: 0,
            color: "#5a3f24",
          });
        }
        if (Math.random() < 0.1 * k) gameAudio.splash(0.15 + 0.2 * k);
      }
      // ¿Atascado en 2H? Se sugiere meter la 4x4.
      const game = useGame.getState();
      if (game.driveMode === "2H" && throttle > 0.1 && speed < 1.2) s.stuck += dt;
      else s.stuck = Math.max(0, s.stuck - dt);
      if (s.stuck > 1.6 && !s.hinted) {
        s.hinted = true;
        game.showNotice("¡Atascado! Mete la 4x4 con G (o 4L para salir seguro)", 3500);
      }
    } else {
      s.was = false;
      s.stuck = 0;
      if (mudAt(carState.position.x, carState.position.z) === 0) s.hinted = false;
    }
  });

  return (
    <group>
      {MUD_PITS.map((p, i) => (
        <mesh key={i} geometry={geos[i]} material={material} position={[p.position[0], 0, p.position[1]]} receiveShadow renderOrder={1} />
      ))}
    </group>
  );
}
