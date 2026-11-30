"use client";

import { Suspense, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { INTERACTABLES, MAILBOX } from "@/lib/zones";
import { carState } from "@/lib/carState";
import { useGame } from "@/store/useGame";
import { emitParticles } from "../fx/Particles";
import { ContactLabColliders, ContactLabVisuals } from "./Contact";
import { ExperienceColliders, ExperienceVisuals } from "./Experience";
import { ProjectsColliders, ProjectsVisuals } from "./Projects";
import { SkillBlocks, SkillsSigns } from "./Skills";
import { TimelineColliders, TimelineVisuals } from "./Timeline";

/** Todo lo físico de las zonas (dentro de <Physics>): sin <Text> aquí dentro. */
export function ZonesPhysics() {
  return (
    <>
      <ProjectsColliders />
      <ExperienceColliders />
      <SkillBlocks />
      <TimelineColliders />
      <ContactLabColliders />
    </>
  );
}

/** Lo visual de las zonas (fuera de <Physics>, con su propio Suspense por los textos). */
export function ZonesVisuals() {
  return (
    <>
      <ProjectsVisuals />
      <Suspense fallback={null}>
        <ExperienceVisuals />
        <SkillsSigns />
        <TimelineVisuals />
        <ContactLabVisuals />
      </Suspense>
      <InteractionScanner />
    </>
  );
}

const CONFETTI = ["#ff6b5b", "#ffb020", "#22c38e", "#4f8cff", "#c86bff", "#ffffff"];

/** Detecta el elemento interactivo más cercano y lanza confeti al llegar a Contacto. */
function InteractionScanner() {
  const acc = useRef(0);
  const lastZone = useRef<string | null>(null);

  useFrame((_, dt) => {
    acc.current += dt;
    if (acc.current < 0.1) return;
    acc.current = 0;
    const game = useGame.getState();
    const { x, z } = carState.position;

    let best: string | null = null;
    let bestD = Infinity;
    for (const it of INTERACTABLES) {
      const d = Math.hypot(x - it.position[0], z - it.position[1]);
      if (d < it.radius && d < bestD) {
        best = it.id;
        bestD = d;
      }
    }
    // Dentro del círculo de una zona, E abre el elemento más cercano de esa zona
    // aunque el coche no esté justo delante del cartel.
    if (!best && game.currentZone) {
      let zoneBest = Infinity;
      for (const it of INTERACTABLES) {
        if (it.zone !== game.currentZone) continue;
        const d = Math.hypot(x - it.position[0], z - it.position[1]);
        if (d < zoneBest) {
          zoneBest = d;
          best = it.id;
        }
      }
    }
    if (carState.destroyed) best = null;
    if (game.nearby !== best) game.setNearby(best);

    // ¡Meta! Confeti la primera vez que entras en Contacto en cada visita.
    if (game.currentZone === "contacto" && lastZone.current !== "contacto") {
      for (const color of CONFETTI) {
        emitParticles({
          kind: "smoke",
          position: { x: MAILBOX.position[0], y: 7, z: MAILBOX.position[1] },
          count: 14,
          spread: 2,
          velocity: { x: 0, y: 7, z: 0 },
          speedJitter: 5,
          gravity: 9,
          size: [0.12, 0.2],
          life: [1.6, 2.6],
          grow: 0,
          color,
        });
      }
    }
    lastZone.current = game.currentZone;
  });

  return null;
}
