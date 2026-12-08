"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { cv, skillCategoryLabel, type SkillCategory } from "@/data/cv";
import { INTERACTABLES, interactableById, MILESTONES } from "@/lib/zones";
import { useGame } from "@/store/useGame";
import { LAB_CATEGORIES, LAB_DEMOS, demoBySlug } from "@/lib/labDemos";
import { useWorld } from "@/store/useWorld";

gsap.registerPlugin(useGSAP);

const clean = (s: string) => s.replace(/^TODO\s*·\s*/, "");

function Chips({ items, color = "#120f1d" }: { items: string[]; color?: string }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((t) => (
        <li key={t} className="rounded-lg px-2.5 py-1 text-xs font-bold" style={{ background: `${color}14`, color }}>
          {t}
        </li>
      ))}
    </ul>
  );
}

function Dots({ level, color }: { level: number; color: string }) {
  return (
    <span className="flex gap-1" role="img" aria-label={`Nivel ${level} de 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className="size-2.5 rounded-full" style={{ background: i <= level ? color : "#120f1d22" }} />
      ))}
    </span>
  );
}

const CAT_COLOR: Record<SkillCategory, string> = { frontend: "#4f8cff", backend: "#ff6b5b", herramientas: "#1aa577", blandas: "#a24fe0" };
const KIND_COLOR = { estudios: "#a24fe0", trabajo: "#4f8cff", curso: "#1aa577", hito: "#e09100" } as const;

function ProjectBody({ id }: { id: string }) {
  const p = cv.projects.find((x) => x.id === id);
  if (!p) return null;
  return (
    <>
      <div className="h-2 w-16 rounded-full" style={{ background: p.color }} />
      <h2 id="panel-title" className="mt-3 font-display text-3xl font-bold">
        {clean(p.title)}
      </h2>
      {p.featured && <p className="mt-1 text-sm font-bold text-[#c27c00]">★ Proyecto destacado</p>}
      <p className="mt-4 leading-relaxed text-ink/75">{p.description}</p>
      {p.images.length > 0 && (
        <div className="mt-5 grid grid-cols-2 gap-2">
          {p.images.map((src) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src} src={src} alt={`Captura de ${clean(p.title)}`} className="aspect-video w-full rounded-xl object-cover ring-1 ring-ink/10" />
          ))}
        </div>
      )}
      <h3 className="mt-6 mb-2 text-xs font-bold tracking-wider text-ink/50 uppercase">Tecnologías</h3>
      <Chips items={p.technologies} color={p.color} />
      {(p.demoUrl || p.repoUrl) && (
        <div className="mt-6 flex flex-wrap gap-3">
          {p.demoUrl && p.demoUrl.startsWith("/lab") && (
            <button
              type="button"
              onClick={() => useGame.getState().openDemo(p.demoUrl!, demoBySlug(p.demoUrl!.replace("/lab/", ""))?.title ?? clean(p.title))}
              className="rounded-xl bg-ink px-4 py-2.5 font-bold text-cream"
            >
              ▶ Ver demo aquí
            </button>
          )}
          {p.demoUrl && !p.demoUrl.startsWith("/lab") && (
            <a href={p.demoUrl} target="_blank" rel="noopener" className="rounded-xl bg-ink px-4 py-2.5 font-bold text-cream">
              Ver demo ↗
            </a>
          )}
          {p.repoUrl && (
            <a href={p.repoUrl} target="_blank" rel="noopener" className="rounded-xl border-2 border-ink/15 px-4 py-2.5 font-bold">
              Código ↗
            </a>
          )}
        </div>
      )}
    </>
  );
}

function ExperienceBody({ id }: { id: string }) {
  const job = cv.experience.find((x) => x.id === id);
  if (!job) return null;
  return (
    <>
      <p className="text-sm font-bold tracking-wider uppercase" style={{ color: job.color }}>
        {job.start} – {job.end ?? "Actualidad"}
      </p>
      <h2 id="panel-title" className="mt-1 font-display text-3xl font-bold">
        {job.company}
      </h2>
      <p className="text-lg text-ink/70">{job.role}</p>
      <ul className="mt-5 space-y-3">
        {job.achievements.map((a) => (
          <li key={a} className="flex gap-3 leading-relaxed text-ink/80">
            <span className="mt-2 size-2 shrink-0 rounded-full" style={{ background: job.color }} />
            {a}
          </li>
        ))}
      </ul>
      <h3 className="mt-6 mb-2 text-xs font-bold tracking-wider text-ink/50 uppercase">Tecnologías</h3>
      <Chips items={job.technologies} color={job.color} />
    </>
  );
}

function MilestoneBody({ index }: { index: number }) {
  const m = MILESTONES[index]?.milestone;
  if (!m) return null;
  return (
    <>
      <p className="font-display text-6xl font-bold" style={{ color: KIND_COLOR[m.kind] }}>
        {m.year}
      </p>
      <h2 id="panel-title" className="mt-2 font-display text-2xl font-bold">
        {clean(m.title)}
      </h2>
      <p className="mt-1 inline-block rounded-md px-2 py-0.5 text-xs font-bold text-white uppercase" style={{ background: KIND_COLOR[m.kind] }}>
        {m.kind}
      </p>
      <p className="mt-4 leading-relaxed text-ink/75">{m.description}</p>
    </>
  );
}

/** Foto de perfil redonda (si hay). */
function Avatar({ className = "size-16" }: { className?: string }) {
  const { profile } = cv;
  if (!profile.photo) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={profile.photo} alt={`Foto de ${profile.name}`} width={128} height={128} className={`shrink-0 rounded-full object-cover ring-4 ring-coral/30 ${className}`} />;
}

function TimelineBody() {
  const { education } = cv.profile;
  const items = [...cv.timeline].sort((a, b) => a.year - b.year);
  return (
    <>
      <div className="flex items-center gap-4">
        <Avatar />
        <div>
          <h2 id="panel-title" className="font-display text-3xl font-bold">
            Formación y trayectoria
          </h2>
          <p className="text-sm text-ink/60">
            {cv.profile.name} · {cv.profile.headline}
          </p>
        </div>
      </div>
      <div className="mt-4 rounded-2xl bg-[#a24fe0]/10 p-4">
        <p className="font-bold">🎓 {education.degree}</p>
        <p className="text-sm text-ink/70">
          {education.school} · {education.years}
        </p>
      </div>
      <ol className="mt-6 space-y-4 border-l-2 border-ink/10 pl-5">
        {items.map((m) => (
          <li key={`${m.year}-${m.title}`} className="relative">
            <span className="absolute top-1.5 -left-[1.69rem] size-3 rounded-full ring-4 ring-white" style={{ background: KIND_COLOR[m.kind] }} />
            <p className="font-display text-lg font-bold" style={{ color: KIND_COLOR[m.kind] }}>
              {m.year}
            </p>
            <p className="font-semibold">{clean(m.title)}</p>
            <p className="text-sm text-ink/65">{m.description}</p>
          </li>
        ))}
      </ol>
    </>
  );
}

function SkillsBody() {
  const discovered = useWorld((s) => s.discoveredSkills);
  const cats = (Object.keys(skillCategoryLabel) as SkillCategory[]).filter((c) => cv.skills.some((s) => s.category === c));
  return (
    <>
      <h2 id="panel-title" className="font-display text-3xl font-bold">
        Skills
      </h2>
      <p className="mt-1 text-sm text-ink/60">
        Has hecho volar {discovered.size} de {cv.skills.length} bloques 🧱
      </p>
      <div className="mt-5 grid gap-6 sm:grid-cols-2">
        {cats.map((c) => (
          <section key={c}>
            <h3 className="mb-2 text-xs font-bold tracking-wider uppercase" style={{ color: CAT_COLOR[c] }}>
              {skillCategoryLabel[c]}
            </h3>
            <ul className="space-y-1.5">
              {cv.skills
                .filter((s) => s.category === c)
                .map((s) => (
                  <li key={s.name} className="flex items-center justify-between gap-3 text-sm">
                    <span className={discovered.has(s.name) ? "font-bold" : ""}>{s.name}</span>
                    <Dots level={s.level} color={CAT_COLOR[c]} />
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}

function ContactBody() {
  const { profile } = cv;
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(profile.email);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* el portapapeles puede no estar disponible */
    }
  };
  return (
    <>
      <div className="flex items-center gap-4">
        <Avatar className="size-20" />
        <div>
          <p className="text-3xl" aria-hidden>
            📬🏁
          </p>
          <h2 id="panel-title" className="font-display text-3xl font-bold">
            ¡Llegaste a la meta!
          </h2>
        </div>
      </div>
      <p className="mt-2 text-ink/70">
        ¿Hablamos? Estoy en {profile.location} y abierto a nuevos proyectos y oportunidades.
      </p>
      <div className="mt-6 grid gap-3">
        <a href={`mailto:${profile.email}`} className="flex items-center justify-between rounded-2xl bg-coral px-5 py-4 font-bold text-white">
          <span>✉️ {profile.email}</span>
          <span>Escribir →</span>
        </a>
        <button type="button" onClick={copy} className="rounded-2xl border-2 border-ink/10 px-5 py-3 text-left font-bold">
          {copied ? "✅ ¡Email copiado!" : "📋 Copiar email"}
        </button>
        {profile.linkedin && (
          <a href={profile.linkedin} target="_blank" rel="me noopener" className="rounded-2xl border-2 border-ink/10 px-5 py-3 font-bold">
            💼 LinkedIn ↗
          </a>
        )}
        {profile.github && (
          <a href={profile.github} target="_blank" rel="me noopener" className="rounded-2xl border-2 border-ink/10 px-5 py-3 font-bold">
            🐙 GitHub ↗
          </a>
        )}
        {profile.cvPdf && (
          <a href={profile.cvPdf} download className="rounded-2xl border-2 border-ink/10 px-5 py-3 font-bold">
            📄 Descargar CV en PDF
          </a>
        )}
        <Link href="/cv" className="rounded-2xl bg-ink px-5 py-3 text-center font-bold text-cream">
          Ver CV clásico
        </Link>
      </div>
    </>
  );
}

function LabBody() {
  return (
    <>
      <p className="text-4xl" aria-hidden>
        🧪
      </p>
      <h2 id="panel-title" className="mt-2 font-display text-3xl font-bold">
        Laboratorio
      </h2>
      <p className="mt-2 text-ink/70">Demos en vivo de lo que construyo. Se abren aquí mismo: pulsa «Volver al juego» y sigues donde estabas.</p>
      {LAB_CATEGORIES.map((cat) => (
      <section key={cat} className="mt-5">
      <h3 className="mb-2 text-xs font-bold tracking-wider text-ink/50 uppercase">{cat}</h3>
      <ul className="grid gap-2">
        {LAB_DEMOS.filter((d) => d.category === cat).map((d) => (
          <li key={d.slug}>
            <button
              type="button"
              onClick={() => useGame.getState().openDemo(`/lab/${d.slug}`, d.title)}
              className="flex w-full items-center gap-4 rounded-2xl p-3 text-left ring-1 ring-ink/10 transition hover:-translate-y-0.5 hover:ring-ink/25"
            >
              <span className="grid size-12 shrink-0 place-items-center rounded-xl text-2xl" style={{ background: `${d.color}22` }} aria-hidden>
                {d.emoji}
              </span>
              <span className="min-w-0">
                <span className="block font-bold">{d.title}</span>
                <span className="block truncate text-sm text-ink/60">{d.tagline}</span>
              </span>
              <span className="ml-auto font-bold" style={{ color: d.color }} aria-hidden>
                ▶
              </span>
            </button>
          </li>
        ))}
      </ul>
      </section>
      ))}
      <button
        type="button"
        onClick={() => useGame.getState().openDemo("/lab", "Laboratorio")}
        className="mt-5 block w-full rounded-2xl bg-ink px-5 py-3 text-center font-bold text-cream"
      >
        Ver todo el Laboratorio
      </button>
    </>
  );
}

/** Tipos de panel que forman una serie navegable (anterior / siguiente). */
const SERIES = new Set(["project", "experience", "milestone"]);

/** Elementos de la misma serie que el panel abierto, en orden. */
function siblingsOf(id: string | null) {
  const item = id ? interactableById(id) : null;
  if (!item || !SERIES.has(item.kind)) return [];
  return INTERACTABLES.filter((i) => i.kind === item.kind);
}

/** Dirección del último cambio (para la animación de deslizamiento). */
let slideDir = 0;

/** Pasa al elemento anterior (-1) o siguiente (+1) de la serie, en bucle. */
export function stepPanel(dir: 1 | -1) {
  const game = useGame.getState();
  const list = siblingsOf(game.openPanel);
  if (list.length < 2) return;
  const idx = list.findIndex((i) => i.id === game.openPanel);
  const next = list[(idx + dir + list.length) % list.length]!;
  slideDir = dir;
  game.setOpenPanel(next.id);
}

function goTo(id: string, fromIdx: number, toIdx: number) {
  slideDir = toIdx > fromIdx ? 1 : -1;
  useGame.getState().setOpenPanel(id);
}

const SERIES_NOUN: Record<string, string> = { project: "proyecto", experience: "empresa", milestone: "hito" };

/** Panel HTML con la información completa. El coche se detiene mientras está abierto. */
export default function Panel() {
  const openPanel = useGame((s) => s.openPanel);
  const setOpenPanel = useGame((s) => s.setOpenPanel);
  const root = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const item = openPanel ? interactableById(openPanel) : null;
  const siblings = siblingsOf(openPanel);
  const index = siblings.findIndex((s) => s.id === openPanel);

  useGSAP(
    () => {
      if (!item) {
        wasOpen.current = false;
        return;
      }
      if (wasOpen.current && slideDir !== 0) {
        // Cambio dentro de la serie: deslizar el contenido.
        gsap.fromTo(".panel-content", { x: slideDir * 60, autoAlpha: 0 }, { x: 0, autoAlpha: 1, duration: 0.4, ease: "power3.out" });
        gsap.fromTo(".panel-content li, .panel-content p", { x: slideDir * 20, autoAlpha: 0 }, { x: 0, autoAlpha: 1, duration: 0.3, stagger: 0.02, delay: 0.08 });
      } else {
        gsap.fromTo(".panel-backdrop", { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.25 });
        gsap.fromTo(".panel-card", { y: 40, scale: 0.96, autoAlpha: 0 }, { y: 0, scale: 1, autoAlpha: 1, duration: 0.45, ease: "back.out(1.6)" });
        gsap.fromTo(".panel-content li, .panel-content h2, .panel-content p", { y: 10, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.35, stagger: 0.025, delay: 0.1 });
      }
      wasOpen.current = true;
      slideDir = 0;
      scroller.current?.scrollTo({ top: 0 });
    },
    { scope: root, dependencies: [item?.id] },
  );

  useEffect(() => {
    if (item && !wasOpen.current) closeBtn.current?.focus();
  }, [item]);

  if (!item) return null;
  const close = () => setOpenPanel(null);
  const hasSeries = siblings.length > 1;
  const noun = SERIES_NOUN[item.kind] ?? "elemento";

  // Deslizar con el dedo en móvil.
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") swipe.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s || !hasSeries) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(e.clientY - s.y) * 1.5) stepPanel(dx < 0 ? 1 : -1);
  };

  return (
    <div ref={root} className="absolute inset-0 z-40 flex items-end justify-center p-3 sm:items-center sm:p-6">
      <div className="panel-backdrop absolute inset-0 bg-ink/45 backdrop-blur-[2px]" onClick={close} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="panel-title"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        className="panel-card relative flex max-h-[85dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl bg-white text-ink shadow-2xl"
      >
        <button
          ref={closeBtn}
          type="button"
          onClick={close}
          className="absolute top-4 right-4 z-10 rounded-full bg-ink/5 px-3 py-1.5 text-sm font-bold hover:bg-ink/10"
          aria-label="Cerrar panel"
        >
          ✕ <span className="hidden sm:inline">Esc</span>
        </button>

        <div ref={scroller} className="overflow-x-hidden overflow-y-auto p-6 sm:p-8">
          <div className="panel-content" aria-live="polite">
            {item.kind === "project" && item.refId && <ProjectBody id={item.refId} />}
            {item.kind === "experience" && item.refId && <ExperienceBody id={item.refId} />}
            {item.kind === "milestone" && item.refId && <MilestoneBody index={Number(item.refId)} />}
            {item.kind === "timeline" && <TimelineBody />}
            {item.kind === "skills" && <SkillsBody />}
            {item.kind === "contact" && <ContactBody />}
            {item.kind === "lab" && <LabBody />}
          </div>
        </div>

        {hasSeries && (
          <nav aria-label={`Navegar entre cada ${noun}`} className="flex items-center justify-between gap-3 border-t border-ink/10 bg-ink/3 px-4 py-3 sm:px-6">
            <button
              type="button"
              onClick={() => stepPanel(-1)}
              className="flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-sm font-bold shadow-sm ring-1 ring-ink/10 transition hover:-translate-x-0.5 hover:ring-ink/25"
              aria-label={`Ver ${noun} anterior`}
            >
              ← <span className="hidden sm:inline">Anterior</span>
            </button>

            <div className="flex flex-col items-center gap-1.5">
              <div className="flex gap-1.5">
                {siblings.map((s, i) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => i !== index && goTo(s.id, index, i)}
                    aria-label={`Ir a ${clean(s.label)}`}
                    aria-current={i === index}
                    className={`h-2.5 rounded-full transition-all ${i === index ? "w-6 bg-ink" : "w-2.5 bg-ink/20 hover:bg-ink/40"}`}
                  />
                ))}
              </div>
              <span className="text-xs font-bold text-ink/50 tabular-nums">
                {index + 1} / {siblings.length}
                <span className="hidden sm:inline"> · usa ← →</span>
              </span>
            </div>

            <button
              type="button"
              onClick={() => stepPanel(1)}
              className="flex items-center gap-1.5 rounded-xl bg-ink px-3 py-2 text-sm font-bold text-cream shadow-sm transition hover:translate-x-0.5"
              aria-label={`Ver siguiente ${noun}`}
            >
              <span className="hidden sm:inline">Siguiente</span> →
            </button>
          </nav>
        )}
      </div>
    </div>
  );
}
