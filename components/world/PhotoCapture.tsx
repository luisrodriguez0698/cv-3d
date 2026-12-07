"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { cv } from "@/data/cv";
import { photo } from "@/lib/cameraControl";
import { useGame } from "@/store/useGame";

/**
 * Captura del modo foto. Se ejecuta después del postprocesado (prioridad 2) y lee el canvas en el
 * mismo fotograma, así no hace falta preserveDrawingBuffer. Añade una firma discreta abajo.
 * Con calidad baja no hay EffectComposer: como este useFrame tiene prioridad, renderiza él.
 */
export default function PhotoCapture() {
  const { gl, scene, camera } = useThree();
  const quality = useGame((s) => s.quality);

  useFrame(() => {
    if (quality === "low") gl.render(scene, camera);
    if (!photo.capture) return;
    photo.capture = false;
    const src = gl.domElement;
    const out = document.createElement("canvas");
    out.width = src.width;
    out.height = src.height;
    const ctx = out.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(src, 0, 0);
    const pad = Math.round(out.height * 0.025);
    const size = Math.max(14, Math.round(out.height * 0.022));
    ctx.font = `700 ${size}px Fredoka, system-ui, sans-serif`;
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = size * 0.4;
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.fillText(`${cv.profile.shortName} · CV 3D · ${window.location.host}`, out.width - pad, out.height - pad);
    out.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `isla-cv-3d-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    }, "image/png");
  }, 2);

  return null;
}
