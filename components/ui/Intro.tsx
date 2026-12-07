"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { cv } from "@/data/cv";
import { cameraControl, recenterCamera } from "@/lib/cameraControl";
import { useGame } from "@/store/useGame";
import { useTour } from "@/store/useTour";

/** El recorrido pedido con ?tour se lanza una sola vez por carga de página. */
let tourRequested = false;
/** Al volver a entrar a /drive (navegación del cliente), ?tour vuelve a contar. */
export const resetTourRequest = () => void (tourRequested = false);

/**
 * Intro de cámara tipo dron (la anima ChaseCamera): arranca cuando el mundo está listo y nada
 * tapa la pantalla; cualquier tecla, clic o toque la salta. Con ?tour, al terminar empieza el recorrido.
 */
export default function Intro() {
  const phase = useGame((s) => s.phase);
  const intro = useGame((s) => s.intro);
  const gateBlocking = useGame((s) => s.gateBlocking);
  const box = useRef<HTMLDivElement>(null);

  // Empezar.
  useEffect(() => {
    if (phase === "playing" && intro === "pending" && !gateBlocking) {
      cameraControl.introT = 0;
      useGame.getState().setIntro("playing");
    }
  }, [phase, intro, gateBlocking]);

  // Saltar con cualquier tecla / clic / toque.
  useEffect(() => {
    if (intro !== "playing") return;
    const skip = () => {
      useGame.getState().setIntro("done");
    };
    // Un instante de gracia para no saltarla con el mismo toque que la inició.
    const t = window.setTimeout(() => {
      window.addEventListener("keydown", skip);
      window.addEventListener("pointerdown", skip);
    }, 400);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", skip);
      window.removeEventListener("pointerdown", skip);
    };
  }, [intro]);

  // Al terminar: cámara detrás del coche y, si se pidió, recorrido guiado.
  useEffect(() => {
    if (intro !== "done") return;
    recenterCamera();
    if (!tourRequested && phase === "playing") {
      tourRequested = true;
      if (new URLSearchParams(window.location.search).has("tour")) useTour.getState().start();
    }
  }, [intro, phase]);

  // Animación del título.
  useEffect(() => {
    const el = box.current;
    if (intro !== "playing" || !el) return;
    const tl = gsap.timeline();
    tl.fromTo(el.querySelectorAll(".intro-line"), { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.8, stagger: 0.25, ease: "power3.out", delay: 0.6 });
    tl.to(el.querySelectorAll(".intro-line"), { autoAlpha: 0, y: -12, duration: 0.6, stagger: 0.08, ease: "power2.in" }, 5.6);
    return () => void tl.kill();
  }, [intro]);

  if (intro !== "playing") return null;
  const { profile } = cv;
  return (
    <div ref={box} className="pointer-events-none absolute inset-0 z-[60]">
      {/* Franjas de cine */}
      <div className="absolute inset-x-0 top-0 h-[9vh] bg-black/85 motion-safe:animate-[intro-bar_0.6s_ease-out]" />
      <div className="absolute inset-x-0 bottom-0 h-[9vh] bg-black/85 motion-safe:animate-[intro-bar_0.6s_ease-out]" />
      <div className="absolute inset-x-0 bottom-[16vh] px-6 text-center text-cream drop-shadow-[0_3px_12px_rgba(0,0,0,0.55)]">
        <p className="intro-line font-display text-[clamp(14px,2.2vw,20px)] font-bold tracking-[0.3em] text-sun uppercase opacity-0">Bienvenido a mi isla</p>
        <h1 className="intro-line mt-1 font-display text-[clamp(34px,7vw,84px)] leading-none font-bold opacity-0">{profile.shortName}</h1>
        <p className="intro-line mt-2 text-[clamp(14px,2vw,20px)] font-semibold text-cream/90 opacity-0">{profile.headline}</p>
      </div>
      <p className="absolute inset-x-0 bottom-[2.5vh] text-center text-xs font-semibold tracking-wide text-cream/70">Pulsa cualquier tecla o toca la pantalla para saltar</p>
      <style>{`@keyframes intro-bar { from { transform: scaleY(0) } to { transform: scaleY(1) } }`}</style>
    </div>
  );
}
