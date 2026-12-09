"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useMenu } from "@/components/ui/GameMenu";
import { Text } from "@react-three/drei";
import { AdditiveBlending, CylinderGeometry, MeshBasicMaterial, MeshStandardMaterial } from "three";
import { carState } from "@/lib/carState";
import { gameAudio } from "@/lib/audio";
import { heightAt } from "@/lib/terrain";
import { checkpointPose } from "@/lib/arena";
import { CP_RADIUS, TRACKS, lapsFor, passCheckpoint, pauseTick, raceClock, raceTick, useRace } from "@/lib/race";
import { useGame } from "@/store/useGame";
import { FONT } from "./Props";

/**
 * Carrera en línea dentro del mundo: cuenta regresiva, detección de checkpoints propios y arcos
 * (el siguiente en ámbar con un haz de luz, el de después translúcido, la meta a cuadros).
 */

const postGeo = new CylinderGeometry(0.22, 0.28, 6, 8);
const beamGeo = new CylinderGeometry(1.4, 1.4, 60, 12, 1, true);
const GATE_HALF = 7;

function RaceDriver() {
  const lastBeep = useRef(99);
  const endTick = useRef(0);
  const fallTimer = useRef(0);
  const resumeBeep = useRef(99);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const s = useRace.getState();
    if (s.stage === "loading") carState.frozen = true;
    // Red de seguridad: si el coche acabó bajo el suelo (o cayó al vacío), vuelve al último checkpoint.
    if ((s.stage === "countdown" || s.stage === "running") && carState.respawnPoint) {
      const p = carState.position;
      if (p.y < heightAt(p.x, p.z) - 4 || p.y < -60) {
        fallTimer.current += dt;
        if (fallTimer.current > 0.4) {
          fallTimer.current = 0;
          carState.placeRequest = { ...carState.respawnPoint };
          useGame.getState().showNotice("↩️ De vuelta a la pista", 1500);
        }
      } else fallTimer.current = 0;
    }
    if (s.stage === "countdown") {
      carState.frozen = true;
      const left = (s.goAt - performance.now()) / 1000;
      const n = Math.ceil(left);
      if (n !== lastBeep.current && n <= 3 && n >= 1) gameAudio.chime(1);
      lastBeep.current = n;
      if (left <= 0) {
        carState.frozen = false;
        raceClock.time = 0;
        gameAudio.chime(3);
        useRace.setState({ stage: "running" });
      }
      return;
    }
    lastBeep.current = 99;
    endTick.current += dt;
    if (endTick.current > 0.5) {
      endTick.current = 0;
      raceTick();
    }
    if (s.stage !== "running") return;
    // En pausa: coches quietos y reloj detenido (con cuenta regresiva al reanudar).
    if (pauseTick()) {
      if (s.resumeAt !== null) {
        const n = Math.ceil((s.resumeAt - performance.now()) / 1000);
        if (n !== resumeBeep.current && n >= 1) gameAudio.chime(1);
        resumeBeep.current = n;
      }
      return;
    }
    const track = TRACKS[s.config.track];
    if (s.next < track.checkpoints.length) {
      raceClock.time += dt;
      const cp = checkpointPose(track, s.next);
      // (Con altura: en las pistas en 8 no cuenta pasar por el puente encima o por debajo.)
      if (Math.hypot(carState.position.x - cp.x, carState.position.z - cp.z) < CP_RADIUS && Math.abs(carState.position.y - cp.y) < 9 && !carState.destroyed) {
        const r = passCheckpoint();
        const game = useGame.getState();
        if (r === "finish") {
          gameAudio.chime(3);
          game.showNotice("🏁 ¡Meta!", 2500);
        } else if (r === "lap") {
          gameAudio.chime(2);
          game.showNotice(`🔁 Vuelta ${useRace.getState().lap} de ${lapsFor(s.config)}`, 2000);
        } else gameAudio.chime(1);
      }
    }
  });
  return null;
}

function Gates() {
  const stage = useRace((s) => s.stage);
  const next = useRace((s) => s.next);
  const lap = useRace((s) => s.lap);
  const config = useRace((s) => s.config);
  const mats = useMemo(
    () => ({
      next: new MeshStandardMaterial({ color: "#ffb020", emissive: "#ff9a00", emissiveIntensity: 0.6, roughness: 0.5 }),
      later: new MeshStandardMaterial({ color: "#ffffff", transparent: true, opacity: 0.35, roughness: 0.6 }),
      finish: new MeshStandardMaterial({ color: "#16121f", roughness: 0.5 }),
      beam: new MeshBasicMaterial({ color: "#ffb020", transparent: true, opacity: 0.12, blending: AdditiveBlending, depthWrite: false, toneMapped: false }),
    }),
    [],
  );
  useFrame((state) => {
    mats.beam.opacity = 0.1 + Math.sin(state.clock.elapsedTime * 4) * 0.04;
  });
  const track = TRACKS[config.track];
  const gates = useMemo(
    () =>
      // Altura del camino (no del terreno: podía quedar calculada con el mapa anterior) y arco
      // perpendicular a la pista (no hacia el checkpoint anterior, que lo dejaba en diagonal).
      track.checkpoints.map((_, i) => checkpointPose(track, i)),
    [track],
  );
  if (stage !== "countdown" && stage !== "running") return null;
  const total = lapsFor(config);
  const last = gates.length - 1;
  // En la cuenta regresiva se ve el primer arco; luego el siguiente y el de después.
  const show = [next, next + 1].filter((i) => i <= last || (track.loop && lap < total));
  return (
    <>
      {show.map((raw, k) => {
        const i = raw % gates.length;
        const g = gates[i]!;
        const isNext = k === 0;
        const isFinish = i === last && (!track.loop || lap >= total);
        const label = isFinish ? "META" : i === last ? `VUELTA ${Math.min(total, lap + 1)}` : `${i + 1} / ${gates.length}`;
        const mat = isNext ? (isFinish ? mats.finish : mats.next) : mats.later;
        return (
          <group key={`${raw}`} position={[g.x, g.y, g.z]} rotation={[0, g.yaw, 0]}>
            {[-1, 1].map((s) => (
              <mesh key={s} geometry={postGeo} material={mat} position={[s * GATE_HALF, 3, 0]} castShadow={isNext} />
            ))}
            <mesh material={mat} position={[0, 6.1, 0]}>
              <boxGeometry args={[GATE_HALF * 2 + 0.6, 1.3, 0.25]} />
            </mesh>
            {[0, Math.PI].map((r) => (
              <Text key={r} font={FONT} fontSize={0.85} position={[0, 6.1, 0]} rotation={[0, r, 0]} translate-z={0.14} color={isNext && !isFinish ? "#16121f" : "#ffffff"} anchorX="center" anchorY="middle">
                {label}
              </Text>
            ))}
            {isNext && <mesh geometry={beamGeo} material={mats.beam} position={[0, 30, 0]} />}
          </group>
        );
      })}
    </>
  );
}

/** Con el garaje abierto, la imagen se corre a la izquierda: la camioneta queda en el hueco libre, no tras el panel. */
function GarageView() {
  const garage = useMenu((s) => s.open && s.tab === "garaje");
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  useEffect(() => {
    if (!garage) return;
    const panel = Math.min(400, size.width * 0.92);
    camera.setViewOffset(size.width, size.height, panel / 2, 0, size.width, size.height);
    camera.updateProjectionMatrix();
    return () => {
      camera.clearViewOffset();
      camera.updateProjectionMatrix();
    };
  }, [garage, camera, size.width, size.height]);
  return null;
}

export default function OnlineRace() {
  return (
    <>
      <GarageView />
      <RaceDriver />
      <Gates />
    </>
  );
}
