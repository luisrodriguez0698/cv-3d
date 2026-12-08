"use client";

import { Suspense, useEffect } from "react";
import { Canvas } from "@react-three/fiber";
import { AdaptiveDpr, PerformanceMonitor } from "@react-three/drei";
import { Physics } from "@react-three/rapier";
import { NeutralToneMapping } from "three";
import Car from "./car/Car";
import ChaseCamera from "./car/ChaseCamera";
import Debris from "./Debris";
import Destructibles from "./Destructibles";
import Particles from "./fx/Particles";
import Effects from "./Effects";
import Lighting from "./Lighting";
import { BreakableColliders, NatureVisuals, useTrees } from "./Nature";
import { Ramps, ZoneColliders, ZoneVisuals } from "./Props";
import { TerrainColliders, TerrainVisuals } from "./Terrain";
import { ZonesPhysics, ZonesVisuals } from "./zones";
import CarAudio from "./car/CarAudio";
import Fun, { Rain, SkidMarks, WheelFx } from "./Fun";
import { ArenaPhysics, ArenaVisuals } from "./arena/Arena";
import { useWorldMode } from "@/lib/worldMode";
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

const DPR: Record<Quality, [number, number]> = {
  high: [1, 1.75],
  medium: [1, 1.4],
  low: [0.75, 1],
};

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
  return (
    <>
      <Lighting />
      {/* Física: solo cuerpos y colisiones. Nada que use Suspense (como <Text>) va aquí dentro. */}
      <Suspense fallback={null}>
        <Physics gravity={[0, -20, 0]} timeStep={1 / 60} updatePriority={-50}>
          <Car />
          <RemoteCars />
          {arena ? <ArenaPhysics /> : <IslandPhysics trees={trees} />}
          <ReadySignal />
        </Physics>
      </Suspense>
      {/* Visuales sin física */}
      {arena ? (
        <Suspense fallback={null}>
          <ArenaVisuals />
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

export default function Experience() {
  const quality = useGame((s) => s.quality);
  const setQuality = useGame((s) => s.setQuality);
  const demoOpen = useGame((s) => s.demo !== null);
  const photoMode = useGame((s) => s.photoMode);

  return (
    <Canvas
      frameloop={demoOpen ? "never" : "always"}
      shadows={quality !== "low" ? "percentage" : false}
      dpr={DPR[quality]}
      camera={{ fov: 55, near: 0.3, far: 900, position: [0, 6, 20] }}
      gl={{ antialias: quality === "low", powerPreference: "high-performance", toneMapping: NeutralToneMapping }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Si el equipo no llega a los fps, bajamos la calidad automáticamente. */}
      <PerformanceMonitor
        flipflops={2}
        onDecline={() => {
          if (useSettings.getState().graphics !== "auto") return;
          const q = useGame.getState().quality;
          if (q === "high") setQuality("medium");
          else if (q === "medium") setQuality("low");
        }}
      />
      <AdaptiveDpr pixelated={false} />
      <World />
      <Effects />
      {photoMode && <PhotoCapture />}
    </Canvas>
  );
}
