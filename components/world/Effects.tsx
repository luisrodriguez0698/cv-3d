"use client";

import { useState } from "react";
import { Bloom, EffectComposer, GodRays, N8AO, SMAA, ToneMapping, Vignette } from "@react-three/postprocessing";
import { KernelSize, ToneMappingMode } from "postprocessing";
import type { Mesh } from "three";
import { useGame } from "@/store/useGame";
import { SunDisc } from "./Atmosphere";

/** Postprocesado según la calidad: AO + rayos de sol + bloom suave + viñeta. En "low" no hay composer. */
export default function Effects() {
  const quality = useGame((s) => s.quality);
  const [sun, setSun] = useState<Mesh | null>(null);

  if (quality === "low") return null;

  if (quality === "medium") {
    return (
      <EffectComposer multisampling={0}>
        <Bloom mipmapBlur intensity={0.5} luminanceThreshold={0.95} luminanceSmoothing={0.2} radius={0.7} />
        <ToneMapping mode={ToneMappingMode.NEUTRAL} />
        <Vignette offset={0.28} darkness={0.55} />
        <SMAA />
      </EffectComposer>
    );
  }

  return (
    <>
      {/* Disco del sol para los rayos (solo en calidad alta). */}
      <SunDisc onReady={setSun} />
      <EffectComposer multisampling={0}>
        <N8AO halfRes aoRadius={2.5} intensity={1.6} distanceFalloff={1} quality="performance" />
        {sun ? <GodRays sun={sun} samples={26} density={0.94} decay={0.93} weight={0.28} exposure={0.42} clampMax={1} blur kernelSize={KernelSize.SMALL} /> : <></>}
        <Bloom mipmapBlur intensity={0.55} luminanceThreshold={0.95} luminanceSmoothing={0.2} radius={0.7} />
        <ToneMapping mode={ToneMappingMode.NEUTRAL} />
        <Vignette offset={0.28} darkness={0.55} />
        <SMAA />
      </EffectComposer>
    </>
  );
}
