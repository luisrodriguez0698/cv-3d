"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { cv, skillCategoryLabel, type SkillCategory } from "@/data/cv";
import { useGame, type SkillToast } from "@/store/useGame";
import { useWorld } from "@/store/useWorld";

const CAT_COLOR: Record<SkillCategory, string> = {
  frontend: "#4f8cff",
  backend: "#ff6b5b",
  herramientas: "#22c38e",
  blandas: "#c86bff",
};

const LEVEL_WORD = ["", "Básico", "Intermedio", "Competente", "Avanzado", "Experto"];

function Toast({ t }: { t: SkillToast }) {
  const ref = useRef<HTMLDivElement>(null);
  const color = CAT_COLOR[t.category];

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const tl = gsap
      .timeline()
      .fromTo(el, { y: -30, scale: 0.85, autoAlpha: 0 }, { y: 0, scale: 1, autoAlpha: 1, duration: 0.45, ease: "back.out(2)" })
      // fromTo (no from): con StrictMode el efecto se monta dos veces y "from" leería el estado a medias.
      .fromTo(el.querySelectorAll(".star"), { scale: 0, rotate: -90 }, { scale: 1, rotate: 0, stagger: 0.07, duration: 0.3, ease: "back.out(3)" }, "-=0.2")
      .fromTo(el.querySelector(".lvl-bar"), { scaleX: 0 }, { scaleX: 1, transformOrigin: "left", duration: 0.5, ease: "power3.out" }, "<")
      .to(el, { y: -16, autoAlpha: 0, duration: 0.35, ease: "power2.in" }, 2.6);
    return () => void tl.kill();
  }, []);

  return (
    <div ref={ref} role="status" className="flex items-center gap-4 rounded-2xl bg-ink/90 px-5 py-3 text-cream shadow-2xl ring-2 backdrop-blur" style={{ ["--tw-ring-color" as string]: color }}>
      <span className="grid size-12 shrink-0 place-items-center rounded-xl font-display text-2xl font-bold text-white" style={{ background: color }} aria-hidden>
        {t.level}
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-bold tracking-widest uppercase" style={{ color }}>
          {skillCategoryLabel[t.category]}
        </p>
        <p className="truncate font-display text-2xl leading-tight font-bold">{t.name}</p>
        <div className="mt-1 flex items-center gap-2">
          <span className="text-lg leading-none text-sun" aria-label={`Nivel ${t.level} de 5`}>
            {[1, 2, 3, 4, 5].map((i) => (
              <span key={i} className={`star inline-block ${i <= t.level ? "" : "opacity-25"}`}>
                ★
              </span>
            ))}
          </span>
          <span className="text-xs font-semibold text-cream/70">
            {LEVEL_WORD[t.level]} · {t.level}/5
          </span>
        </div>
        <div className="mt-1.5 h-1.5 w-44 overflow-hidden rounded-full bg-white/15">
          <div className="lvl-bar h-full rounded-full" style={{ width: `${t.level * 20}%`, background: color }} />
        </div>
      </div>
    </div>
  );
}

/** Avisos grandes al golpear un bloque de skill, con contador de descubiertas. */
export default function SkillToasts() {
  const toasts = useGame((s) => s.skillToasts);
  const discovered = useWorld((s) => s.discoveredSkills.size);
  if (toasts.length === 0) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-20 flex flex-col items-center gap-2 px-4 sm:top-24">
      {toasts.map((t) => (
        <Toast key={t.id} t={t} />
      ))}
      <p className="rounded-full bg-white/90 px-3 py-1 text-xs font-bold text-ink shadow">
        🧱 Skills descubiertas: {discovered} / {cv.skills.length}
      </p>
    </div>
  );
}
