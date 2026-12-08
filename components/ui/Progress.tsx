"use client";

import { useSettings } from "@/lib/settings";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { cv } from "@/data/cv";
import { zoneById } from "@/lib/world";
import { TOKEN_COUNT } from "@/lib/tokens";
import { useGame } from "@/store/useGame";
import { useWorld } from "@/store/useWorld";
import { ACHIEVEMENTS, MISSION, useProgress } from "@/store/useProgress";

/** Panel de la misión, tokens y logros (debajo del minimapa). */
export function MissionTracker() {
  const visited = useProgress((s) => s.visited);
  const tokens = useProgress((s) => s.tokens.length);
  const achievements = useProgress((s) => s.achievements);
  const dismissed = useProgress((s) => s.missionDismissed);
  const guides = useSettings((s) => s.guides);
  const dismissMission = useProgress((s) => s.dismissMission);
  const teleport = useGame((s) => s.teleport);
  const [tab, setTab] = useState<"mision" | "logros" | null>(null);
  // Abierto en escritorio, plegado en pantallas táctiles para no tapar la vista.
  useEffect(() => {
    if (!window.matchMedia("(pointer: coarse)").matches && window.innerHeight >= 820) setTab("mision");
  }, []);
  const tokenRef = useRef<HTMLSpanElement>(null);
  const prevTokens = useRef(tokens);

  // Pequeño "pop" al recoger un token.
  useEffect(() => {
    if (tokens > prevTokens.current && tokenRef.current) gsap.fromTo(tokenRef.current, { scale: 1.6 }, { scale: 1, duration: 0.5, ease: "back.out(3)" });
    prevTokens.current = tokens;
  }, [tokens]);

  const next = MISSION.find((m) => !visited.includes(m.zone));
  const done = visited.filter((z) => MISSION.some((m) => m.zone === z)).length;

  return (
    <div className="pointer-events-auto w-60 overflow-hidden rounded-2xl bg-white/90 text-ink shadow-lg backdrop-blur">
      <div className="flex text-xs font-bold">
        <button type="button" onClick={() => setTab(tab === "mision" ? null : "mision")} aria-expanded={tab === "mision"} className={`flex-1 px-3 py-2 text-left ${tab === "mision" ? "bg-ink text-cream" : ""}`}>
          🎯 Misión {done}/{MISSION.length}
        </button>
        <button type="button" onClick={() => setTab(tab === "logros" ? null : "logros")} aria-expanded={tab === "logros"} className={`px-3 py-2 ${tab === "logros" ? "bg-ink text-cream" : ""}`}>
          🏆 {achievements.length}/{ACHIEVEMENTS.length}
        </button>
        <span ref={tokenRef} className="grid place-items-center px-3 py-2" title="Tokens </> encontrados" aria-label={`Tokens encontrados: ${tokens} de ${TOKEN_COUNT}`}>
          💾 {tokens}/{TOKEN_COUNT}
        </span>
      </div>

      {tab === "mision" && (
        <div className="p-3 text-xs">
          {next && !dismissed ? (
            <p className="mb-2 rounded-lg px-2 py-1.5 font-bold text-white" style={{ background: zoneById(next.zone).color }}>
              ➜ {next.label}
            </p>
          ) : !next ? (
            <p className="mb-2 rounded-lg bg-mint px-2 py-1.5 font-bold text-white">🎓 ¡CV completado!</p>
          ) : null}
          <ol className="space-y-1">
            {MISSION.map((m) => {
              const ok = visited.includes(m.zone);
              const z = zoneById(m.zone);
              return (
                <li key={m.zone} className="flex items-center gap-2">
                  <span className={`grid size-4 shrink-0 place-items-center rounded-full text-[9px] text-white ${ok ? "bg-mint" : "bg-ink/15"}`}>{ok ? "✓" : ""}</span>
                  <button type="button" onClick={() => teleport(m.zone)} className={`truncate text-left hover:underline ${ok ? "text-ink/45 line-through" : ""}`} title={`Ir a ${z.name}`}>
                    {z.emoji} {z.name}
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="mt-2 text-[10px] text-ink/50">Abre un cartel con E en cada zona. Puedes activar las flechas de guía en Jugar → Ajustes.</p>
          {next && guides && (
            <button type="button" onClick={() => dismissMission(!dismissed)} className="mt-1 text-[10px] font-semibold text-ink/50 underline">
              {dismissed ? "Mostrar flecha" : "Ocultar flecha"}
            </button>
          )}
        </div>
      )}

      {tab === "logros" && (
        <ul className="max-h-64 space-y-1.5 overflow-y-auto p-3 text-xs">
          {ACHIEVEMENTS.map((a) => {
            const ok = achievements.includes(a.id);
            return (
              <li key={a.id} className={`flex items-center gap-2 ${ok ? "" : "opacity-45 grayscale"}`}>
                <span className="text-lg">{ok ? a.icon : "🔒"}</span>
                <span className="min-w-0">
                  <span className="block font-bold">{a.title}</span>
                  <span className="block text-ink/60">{a.text}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Avisos de logro estilo consola (arriba a la derecha). */
export function AchievementToasts({ compact = false }: { compact?: boolean }) {
  const toasts = useProgress((s) => s.toasts);
  return (
    <div
      className={
        compact
          ? // Móvil: arriba al centro, bajo la barra superior, sin tapar los controles.
            "pointer-events-none absolute inset-x-0 top-[calc(max(8px,env(safe-area-inset-top))+46px)] z-40 flex flex-col items-center gap-1.5"
          : "pointer-events-none absolute top-28 right-4 flex flex-col items-end gap-2 sm:top-32"
      }
      aria-live="polite"
    >
      {toasts.map((t) => (
        <AchievementToast key={t.key} compact={compact} icon={t.achievement.icon} title={t.achievement.title} text={t.achievement.text} />
      ))}
    </div>
  );
}

function AchievementToast({ icon, title, text, compact }: { icon: string; title: string; text: string; compact: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const tl = gsap
      .timeline()
      .fromTo(el, compact ? { yPercent: -120, autoAlpha: 0 } : { xPercent: 120, autoAlpha: 0 }, { xPercent: 0, yPercent: 0, autoAlpha: 1, duration: 0.5, ease: "back.out(1.6)" })
      .fromTo(el.querySelector(".ach-icon"), { scale: 0, rotate: -120 }, { scale: 1, rotate: 0, duration: 0.5, ease: "back.out(3)" }, "-=0.2")
      .to(el, compact ? { yPercent: -120, autoAlpha: 0, duration: 0.4, ease: "power2.in" } : { xPercent: 120, autoAlpha: 0, duration: 0.4, ease: "power2.in" }, 3.7);
    return () => void tl.kill();
  }, [compact]);
  if (compact) {
    return (
      <div ref={ref} role="status" className="flex max-w-[60vw] items-center gap-2 rounded-full bg-ink/90 py-1 pr-4 pl-1 text-cream shadow-xl ring-2 ring-sun/70">
        <span className="ach-icon grid size-8 shrink-0 place-items-center rounded-full bg-sun/20 text-base ring-2 ring-sun">{icon}</span>
        <p className="min-w-0 truncate text-sm">
          <span className="font-bold text-sun">🏆 Logro: </span>
          <span className="font-display font-bold">{title}</span>
        </p>
      </div>
    );
  }
  return (
    <div ref={ref} role="status" className="flex w-72 items-center gap-3 rounded-2xl bg-ink/92 p-3 text-cream shadow-2xl ring-2 ring-sun/70">
      <span className="ach-icon grid size-12 shrink-0 place-items-center rounded-full bg-sun/20 text-2xl ring-2 ring-sun">{icon}</span>
      <div className="min-w-0">
        <p className="text-[10px] font-bold tracking-widest text-sun uppercase">🏆 Logro desbloqueado</p>
        <p className="font-display text-lg leading-tight font-bold">{title}</p>
        <p className="truncate text-xs text-cream/70">{text}</p>
      </div>
    </div>
  );
}

/** Pantalla final al completar la misión. */
export function CompletionModal() {
  const open = useGame((s) => s.openPanel === "completion");
  const setOpenPanel = useGame((s) => s.setOpenPanel);
  const tokens = useProgress((s) => s.tokens.length);
  const achievements = useProgress((s) => s.achievements.length);
  const skills = useWorld((s) => s.discoveredSkills.size);
  const card = useRef<HTMLDivElement>(null);
  const { profile } = cv;

  useEffect(() => {
    if (!open || !card.current) return;
    const host = card.current.parentElement!;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduce) {
      gsap.fromTo(card.current, { scale: 0.8, y: 40, autoAlpha: 0 }, { scale: 1, y: 0, autoAlpha: 1, duration: 0.7, ease: "back.out(1.7)" });
      gsap.from(card.current.querySelectorAll(".stat"), { y: 20, autoAlpha: 0, stagger: 0.08, delay: 0.3, duration: 0.5 });
      const colors = ["#ff6b5b", "#ffb020", "#22c38e", "#4f8cff", "#c86bff"];
      for (let i = 0; i < 80; i++) {
        const c = document.createElement("span");
        c.style.cssText = `position:absolute;left:${Math.random() * 100}%;top:-20px;width:9px;height:14px;border-radius:2px;background:${colors[i % 5]};pointer-events:none`;
        host.appendChild(c);
        gsap.to(c, { y: window.innerHeight + 40, x: gsap.utils.random(-100, 100), rotate: gsap.utils.random(-720, 720), duration: gsap.utils.random(2, 3.5), delay: Math.random() * 0.5, ease: "power1.in", onComplete: () => c.remove() });
      }
    }
  }, [open]);

  if (!open) return null;
  const close = () => setOpenPanel(null);
  const stats = [
    { v: `${MISSION.length}/${MISSION.length}`, l: "zonas" },
    { v: `${skills}/${cv.skills.length}`, l: "skills descubiertas" },
    { v: `${tokens}/${TOKEN_COUNT}`, l: "tokens </>" },
    { v: `${achievements}/${ACHIEVEMENTS.length}`, l: "logros" },
  ];

  return (
    <div className="absolute inset-0 z-50 grid place-items-center overflow-hidden bg-ink/60 p-4 backdrop-blur-sm">
      <div ref={card} role="dialog" aria-modal="true" aria-labelledby="done-title" className="relative w-full max-w-lg rounded-3xl bg-white p-8 text-center text-ink shadow-2xl">
        <p className="text-6xl">🎓</p>
        <h2 id="done-title" className="mt-3 font-display text-4xl font-bold">
          ¡CV completado!
        </h2>
        <p className="mt-2 text-ink/70">Recorriste toda mi isla. Gracias por tomarte el tiempo de conocerme: ¿hablamos?</p>
        <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {stats.map((s) => (
            <div key={s.l} className="stat rounded-2xl bg-ink/5 p-3">
              <dd className="font-display text-2xl font-bold">{s.v}</dd>
              <dt className="text-xs text-ink/60">{s.l}</dt>
            </div>
          ))}
        </dl>
        <div className="mt-7 grid gap-2 sm:grid-cols-2">
          <a href={`mailto:${profile.email}`} className="rounded-2xl bg-coral px-5 py-3 font-bold text-white">
            ✉️ Escribirme
          </a>
          <Link href="/cv" className="rounded-2xl bg-ink px-5 py-3 font-bold text-cream">
            Ver CV clásico
          </Link>
          {profile.cvPdf && (
            <a href={profile.cvPdf} download className="rounded-2xl border-2 border-ink/10 px-5 py-3 font-bold sm:col-span-2">
              📄 Descargar CV en PDF
            </a>
          )}
        </div>
        <button type="button" onClick={close} className="mt-4 text-sm font-semibold text-ink/60 underline">
          Seguir conduciendo 🚗 (busca los tokens y logros que faltan)
        </button>
      </div>
    </div>
  );
}
