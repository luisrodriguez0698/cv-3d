"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { useGame } from "@/store/useGame";

/**
 * Visor de demos dentro del juego: abre /lab/... en un iframe a pantalla completa.
 * El mundo 3D queda en pausa (sin renderizar) y al volver todo sigue igual.
 */
export default function DemoViewer() {
  const demo = useGame((s) => s.demo);
  const closeDemo = useGame((s) => s.closeDemo);
  const root = useRef<HTMLDivElement>(null);
  const backBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!demo) return;
    backBtn.current?.focus();
    if (root.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.fromTo(root.current, { yPercent: 6, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: 0.45, ease: "power3.out" });
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeDemo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [demo, closeDemo]);

  if (!demo) return null;

  return (
    <div ref={root} className="absolute inset-0 z-[60] flex flex-col bg-ink" role="dialog" aria-modal="true" aria-label={`Demo: ${demo.title}`}>
      <header className="flex items-center gap-3 border-b border-white/10 bg-ink px-3 py-2 text-cream sm:px-4">
        <button
          ref={backBtn}
          type="button"
          onClick={closeDemo}
          className="flex items-center gap-2 rounded-xl bg-coral px-4 py-2 font-display font-bold text-white shadow-lg transition hover:brightness-110"
        >
          ← Volver al juego
        </button>
        <p className="min-w-0 flex-1 truncate font-display text-lg font-bold">
          <span aria-hidden>🧪 </span>
          {demo.title}
        </p>
        <span className="hidden text-xs text-cream/50 sm:inline">Esc para volver</span>
        <a href={demo.url} target="_blank" rel="noopener" className="rounded-xl px-3 py-2 text-sm font-semibold ring-1 ring-white/20 hover:bg-white/10">
          <span className="hidden sm:inline">Abrir en pestaña </span>↗
        </a>
      </header>
      <iframe src={demo.url} title={demo.title} className="min-h-0 w-full flex-1 border-0 bg-white" allow="clipboard-write" />
    </div>
  );
}
