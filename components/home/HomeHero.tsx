"use client";

import Link from "next/link";
import { useRef } from "react";
import gsap from "gsap";
import { SplitText } from "gsap/SplitText";
import { useGSAP } from "@gsap/react";
import { cv } from "@/data/cv";

gsap.registerPlugin(useGSAP, SplitText);

const chips = ["Next.js", "Angular", ".NET (C#)", "SQL Server", "NestJS", "Tailwind", "Azure", "GSAP"];

export default function HomeHero() {
  const root = useRef<HTMLElement>(null);
  const { profile } = cv;

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        const split = SplitText.create(".hero-name", { type: "chars", mask: "chars" });
        const tl = gsap.timeline({ defaults: { ease: "power4.out" } });
        tl.from(".hero-badge", { y: -20, autoAlpha: 0, duration: 0.6 })
          .from(split.chars, { yPercent: 110, rotate: 8, duration: 0.9, stagger: 0.025 }, "-=0.3")
          // La línea con degradado se revela entera (SplitText rompería el background-clip).
          .from(".hero-name-grad", { yPercent: 105, duration: 1, ease: "expo.out" }, "-=0.6")
          .from(".hero-line", { y: 24, autoAlpha: 0, duration: 0.7, stagger: 0.1 }, "-=0.5")
          .from(".hero-cta", { y: 30, scale: 0.9, autoAlpha: 0, duration: 0.7, stagger: 0.12, ease: "back.out(1.8)" }, "-=0.4")
          .from(".hero-chip", { y: 16, autoAlpha: 0, duration: 0.4, stagger: 0.04 }, "-=0.5")
          .from(".hero-road", { scaleX: 0, transformOrigin: "left center", duration: 1.2, ease: "expo.inOut" }, 0.2);

        // Coche que cruza la "carretera" en bucle.
        gsap.fromTo(".hero-car", { xPercent: -150 }, { xPercent: 1200, duration: 7, ease: "none", repeat: -1, delay: 1 });
        // Manchas de color flotando.
        gsap.utils.toArray<HTMLElement>(".hero-blob").forEach((el, i) => {
          gsap.to(el, { x: "random(-60, 60)", y: "random(-40, 40)", scale: "random(0.85, 1.2)", duration: 6 + i, ease: "sine.inOut", repeat: -1, yoyo: true });
        });
        return () => split.revert();
      });
    },
    { scope: root },
  );

  return (
    <main ref={root} className="relative flex min-h-dvh flex-col overflow-hidden bg-ink">
      {/* Fondo */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="hero-blob absolute -left-32 -top-24 size-112 rounded-full bg-coral/30 blur-3xl" />
        <div className="hero-blob absolute -right-24 top-1/4 size-104 rounded-full bg-sky/25 blur-3xl" />
        <div className="hero-blob absolute bottom-0 left-1/3 size-88 rounded-full bg-sun/20 blur-3xl" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_0,var(--color-ink)_75%)]" />
      </div>

      <section className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-6 py-16">
        <p className="hero-badge mb-6 inline-flex w-fit items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-1.5 text-sm text-cream/80 backdrop-blur">
          <span className="size-2 animate-pulse rounded-full bg-mint" /> Disponible para nuevos proyectos · {profile.location}
        </p>

        <h1 className="font-display text-[clamp(2.6rem,8vw,6.5rem)] leading-[0.95] font-bold tracking-tight">
          <span className="hero-name block">{profile.name.split(" ").slice(0, 2).join(" ")}</span>
          <span className="block overflow-hidden pb-[0.08em]">
            <span className="hero-name-grad block bg-linear-to-r from-coral via-sun to-grape bg-clip-text text-transparent">
              {profile.name.split(" ").slice(2).join(" ")}
            </span>
          </span>
        </h1>

        <p className="hero-line mt-6 max-w-2xl text-lg text-cream/80 md:text-xl">{profile.headline}</p>
        <p className="hero-line mt-2 max-w-2xl text-cream/60">
          +{profile.yearsOfExperience} años construyendo productos web. Conduce por mi CV en un mundo 3D o léelo en versión clásica.
        </p>

        <div className="mt-10 flex flex-wrap items-center gap-4">
          <div className="hero-cta">
          <Link
            href="/drive"
            className="group inline-flex items-center gap-3 rounded-2xl bg-coral px-8 py-4 font-display text-xl font-bold text-white shadow-[0_8px_0_#c4483b] transition-transform hover:-translate-y-0.5 active:translate-y-1 active:shadow-[0_3px_0_#c4483b]"
          >
            Conducir <span className="transition-transform group-hover:translate-x-1">🚗</span>
          </Link>
          </div>
          <div className="hero-cta">
          <Link
            href="/drive?tour"
            className="inline-flex items-center gap-3 rounded-2xl bg-sun px-6 py-4 font-display text-xl font-bold text-ink shadow-[0_8px_0_#c98a10] transition-transform hover:-translate-y-0.5 active:translate-y-1 active:shadow-[0_3px_0_#c98a10]"
            title="La camioneta conduce sola por todo el CV"
          >
            ▶ Recorrido guiado <span className="text-sm font-semibold text-ink/70">2 min</span>
          </Link>
          </div>
          <div className="hero-cta">
          <Link
            href="/cv"
            className="inline-flex items-center gap-3 rounded-2xl border-2 border-cream/20 bg-white/5 px-8 py-4 font-display text-xl font-bold text-cream backdrop-blur transition-colors hover:border-cream/50 hover:bg-white/10"
          >
            Ver CV clásico
          </Link>
          </div>
          <div className="hero-cta">
          <Link
            href="/lab"
            className="inline-flex items-center gap-2 rounded-2xl px-5 py-4 font-display text-xl font-bold text-teal underline-offset-4 transition-colors hover:underline"
          >
            Laboratorio 🧪
          </Link>
          </div>
          {profile.cvPdf && (
            <div className="hero-cta">
            <a
              href={profile.cvPdf}
              download
              className="inline-flex items-center gap-2 rounded-2xl px-5 py-4 font-display text-xl font-bold text-cream/80 underline-offset-4 transition-colors hover:text-cream hover:underline"
            >
              📄 Descargar CV
            </a>
            </div>
          )}
        </div>

        <ul className="mt-10 flex flex-wrap gap-2" aria-label="Tecnologías principales">
          {chips.map((c) => (
            <li key={c} className="hero-chip rounded-full bg-white/8 px-3 py-1 text-sm text-cream/70 ring-1 ring-white/10">
              {c}
            </li>
          ))}
        </ul>
      </section>

      {/* Carretera decorativa */}
      <div aria-hidden className="relative z-10 h-20 overflow-hidden">
        <div className="hero-road absolute inset-x-0 bottom-6 h-10 bg-[#2a2638]">
          <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 bg-[repeating-linear-gradient(90deg,#ffb020_0_32px,transparent_32px_64px)]" />
        </div>
        <div className="hero-car absolute bottom-9 left-0 text-5xl">
          <span className="inline-block -scale-x-100">🏎️</span>
        </div>
      </div>
    </main>
  );
}
