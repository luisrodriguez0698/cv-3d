"use client";

import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { useGame } from "@/store/useGame";

/** Postprocesado según la calidad: AO + bloom suave + viñeta. En "low" no hay composer. */
export default function Effects() {
  const quality = useGame((s) => s.quality);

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
    <EffectComposer multisampling={0}>
      <N8AO halfRes aoRadius={2.5} intensity={1.6} distanceFalloff={1} quality="performance" />
      <Bloom mipmapBlur intensity={0.55} luminanceThreshold={0.95} luminanceSmoothing={0.2} radius={0.7} />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <Vignette offset={0.28} darkness={0.55} />
      <SMAA />
    </EffectComposer>
  );
}
