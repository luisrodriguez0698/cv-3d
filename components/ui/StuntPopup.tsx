"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { useStunt } from "@/store/useStunt";

const RATINGS: [number, string][] = [
  [2.2, "¡Vuelo épico!"],
  [1.5, "¡Gran salto!"],
  [1.0, "¡Buen salto!"],
  [0, "¡Salto!"],
];

/** Aviso grande al aterrizar un salto, con el tiempo en el aire y la mejor marca. */
export default function StuntPopup() {
  const current = useStunt((s) => s.current);
  const best = useStunt((s) => s.best);
  const clear = useStunt((s) => s.clear);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!current) return;
    const el = ref.current;
    const timer = window.setTimeout(() => clear(current.key), 2200);
    if (el && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.fromTo(el, { scale: 0.4, autoAlpha: 0, rotate: -8 }, { scale: 1, autoAlpha: 1, rotate: 0, duration: 0.45, ease: "back.out(2.4)" });
      gsap.to(el, { autoAlpha: 0, y: -20, duration: 0.35, delay: 1.8, ease: "power2.in" });
    }
    return () => window.clearTimeout(timer);
  }, [current, clear]);

  if (!current) return null;
  const label = RATINGS.find(([min]) => current.seconds >= min)![1];
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[26%] flex justify-center" aria-live="polite">
      <div ref={ref} key={current.key} className="text-center drop-shadow-[0_4px_0_rgba(18,15,29,0.55)]">
        <p className="font-display text-[clamp(26px,6vh,46px)] leading-none font-bold text-white [-webkit-text-stroke:1.5px_#120f1d]">{label}</p>
        <p className="mt-1 font-display text-[clamp(16px,3.6vh,24px)] font-bold text-sun [-webkit-text-stroke:1px_#120f1d]">
          🦅 {current.seconds.toFixed(1)} s en el aire
        </p>
        <p className="mt-1 inline-block rounded-full bg-ink/75 px-3 py-0.5 text-xs font-bold text-cream">
          {current.record ? "🏆 ¡Nuevo récord!" : `Récord: ${best.toFixed(1)} s`}
        </p>
      </div>
    </div>
  );
}
