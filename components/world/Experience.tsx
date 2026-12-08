"use client";

import { Suspense, useEffect, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { Physics } from "@react-three/rapier";
import { NeutralToneMapping } from "three";
import Car from "./car/Car";
import ChaseCamera from "./car/ChaseCamera";
import Debris from "./Debris";
import Destructibles from "./Destructibles";
import Particles from "./fx/Particles";
import Effects from "./Effects";
import DetailCulling from "./DetailCulling";
import Lighting from "./Lighting";
import { BreakableColliders, NatureVisuals, useTrees } from "./Nature";
import { Ramps, ZoneColliders, ZoneVisuals } from "./Props";
import { TerrainColliders, TerrainVisuals } from "./Terrain";
import { ZonesPhysics, ZonesVisuals } from "./zones";
import CarAudio from "./car/CarAudio";
import Fun, { Rain, SkidMarks, WheelFx } from "./Fun";
import { ArenaPhysics, ArenaVisuals } from "./arena/Arena";
import { useWorldMode } from "@/lib/worldMode";
import { useRace } from "@/lib/race";
import Grass from "./Grass";
import Creek from "./Creek";
import MudPits from "./MudPits";
import Sierra from "./Sierra";
import Desert from "./Desert";
import RemoteCars from "./RemoteCars";
import OnlineRace from "./OnlineRace";
import TrafficLights from "./TrafficLights";
import Wildlife from "./Wildlife";
import Atmosphere from "./Atmosphere";
import PhotoCapture from "./PhotoCapture";
import { LookoutPhysics, LookoutSigns } from "./Lookout";
import { useGame, type Quality } from "@/store/useGame";
import { useSettings } from "@/lib/settings";

/** Resolución mínima y máxima (multiplicador de píxeles) por calidad. */
const DPR: Record<Quality, [number, number]> = {
  high: [0.8, 1.5],
  medium: [0.75, 1.25],
  low: [0.65, 1],
};
const maxDpr = (q: Quality) => Math.min(typeof window === "undefined" ? 1 : window.devicePixelRatio || 1, DPR[q][1]);

/** Se monta cuando Rapier (WASM) y el mundo físico están listos. */
function ReadySignal() {
  useEffect(() => {
    useGame.getState().setPhase("ready");
  }, []);
  return null;
}

/** Isla: física de todo lo que hay en ella. */
function IslandPhysics({ trees }: { trees: ReturnType<typeof useTrees> }) {
  return (
    <>
      <TerrainColliders />
      <BreakableColliders trees={trees} />
      <Destructibles />
      <Debris />
      <ZonesPhysics />
      <ZoneColliders />
      <Ramps />
      <LookoutPhysics />
      <Sierra />
      <TrafficLights />
    </>
  );
}

function IslandVisuals({ trees }: { trees: ReturnType<typeof useTrees> }) {
  return (
    <>
      <TerrainVisuals />
      <NatureVisuals trees={trees} />
      <Grass />
      <Creek />
      <Desert />
      <MudPits />
      <Wildlife />
      <Atmosphere />
      <LookoutSigns />
      <ZoneVisuals />
      <ZonesVisuals />
      <Fun />
    </>
  );
}

function World() {
  const trees = useTrees();
  // Carreras: otro mapa (lib/arena). El coche y la cámara son los mismos; cambia el mundo a su alrededor.
  const arena = useWorldMode((s) => s.arena);
  const raceTrack = useRace((s) => s.config.track);
  return (
    <>
      <Lighting />
      {/* Física: solo cuerpos y colisiones. Nada que use Suspense (como <Text>) va aquí dentro. */}
      <Suspense fallback={null}>
        <Physics gravity={[0, -20, 0]} timeStep={1 / 60} updatePriority={-50}>
          <Car />
          <RemoteCars />
          {arena ? <ArenaPhysics key={raceTrack} trackId={raceTrack} /> : <IslandPhysics trees={trees} />}
          <ReadySignal />
        </Physics>
      </Suspense>
      {/* Visuales sin física */}
      {arena ? (
        <Suspense fallback={null}>
          <ArenaVisuals key={raceTrack} trackId={raceTrack} />
          <SkidMarks />
          <WheelFx />
          <Rain />
        </Suspense>
      ) : (
        <IslandVisuals trees={trees} />
      )}
      <OnlineRace />
      <Particles />
      <ChaseCamera />
      <CarAudio />
    </>
  );
}

/** En /drive?debug expone el renderer (draw calls, triángulos, programas) para medir. */
function DebugGl() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const w = window as unknown as { __cv?: Record<string, unknown> };
    if (w.__cv) Object.assign(w.__cv, { gl, scene });
  }, [gl, scene]);
  return null;
}

export default function Experience() {
  const quality = useGame((s) => s.quality);
  const setQuality = useGame((s) => s.setQuality);
  const demoOpen = useGame((s) => s.demo !== null);
  const photoMode = useGame((s) => s.photoMode);
  // Resolución dinámica: si no llega a los fps baja los píxeles (sin quitar efectos); si sobra, los sube.
  const [dpr, setDpr] = useState(() => maxDpr(quality));
  useEffect(() => setDpr(maxDpr(quality)), [quality]);

  return (
    <Canvas
      frameloop={demoOpen ? "never" : "always"}
      shadows={quality !== "low" ? "percentage" : false}
      dpr={dpr}
      camera={{ fov: 55, near: 0.3, far: 900, position: [0, 6, 20] }}
      gl={{ antialias: quality === "low", powerPreference: "high-performance", toneMapping: NeutralToneMapping }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Si el equipo no llega a los fps: primero baja un poco la resolución y, en automático, la
          calidad. Solo baja (nunca sube sola) y espera a que la caída sea sostenida: cada cambio de
          resolución redimensiona el lienzo y provoca un tirón, así que se hace pocas veces. */}
      <PerformanceMonitor
        ms={500}
        iterations={10}
        flipflops={3}
        onDecline={() => {
          const q = useGame.getState().quality;
          const min = DPR[q][0];
          if (dpr > min + 0.01) {
            setDpr((d) => Math.max(min, +(d - 0.2).toFixed(2)));
            return;
          }
          if (useSettings.getState().graphics !== "auto") return;
          if (q === "high") setQuality("medium");
          else if (q === "medium") setQuality("low");
        }}
      />
      <World />
      <DebugGl />
      <DetailCulling />
      <Effects />
      {photoMode && <PhotoCapture />}
    </Canvas>
  );
}
