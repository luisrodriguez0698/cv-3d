"use client";

import Link from "next/link";
import { useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { useGSAP } from "@gsap/react";
import { LAB_CATEGORIES, LAB_DEMOS } from "@/lib/labDemos";

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText);

export default function LabGallery() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        const split = SplitText.create(".lab-title", { type: "chars", mask: "chars" });
        gsap.from(split.chars, { yPercent: 120, duration: 0.9, ease: "power4.out", stagger: 0.03 });
        gsap.from(".lab-sub", { y: 20, autoAlpha: 0, duration: 0.8, delay: 0.4 });

        gsap.utils.toArray<HTMLElement>(".lab-card").forEach((card, i) => {
          gsap.from(card, {
            y: 80,
            rotate: i % 2 ? 2 : -2,
            autoAlpha: 0,
            duration: 0.9,
            ease: "power3.out",
            scrollTrigger: { trigger: card, start: "top 88%" },
          });
          // Emoji con parallax dentro de la tarjeta.
          gsap.to(card.querySelector(".lab-emoji"), {
            yPercent: -40,
            ease: "none",
            scrollTrigger: { trigger: card, start: "top bottom", end: "bottom top", scrub: true },
          });
        });
        return () => split.revert();
      });

      // Inclinación 3D al pasar el ratón (siempre, es una respuesta directa del usuario).
      const cleanups: (() => void)[] = [];
      gsap.utils.toArray<HTMLElement>(".lab-card").forEach((card) => {
        const rx = gsap.quickTo(card, "rotationX", { duration: 0.4, ease: "power3" });
        const ry = gsap.quickTo(card, "rotationY", { duration: 0.4, ease: "power3" });
        const move = (e: PointerEvent) => {
          const r = card.getBoundingClientRect();
          ry(((e.clientX - r.left) / r.width - 0.5) * 10);
          rx(-((e.clientY - r.top) / r.height - 0.5) * 10);
        };
        const leave = () => {
          rx(0);
          ry(0);
        };
        card.addEventListener("pointermove", move);
        card.addEventListener("pointerleave", leave);
        cleanups.push(() => {
          card.removeEventListener("pointermove", move);
          card.removeEventListener("pointerleave", leave);
        });
      });
      return () => cleanups.forEach((c) => c());
    },
    { scope: root },
  );

  return (
    <main ref={root} className="min-h-dvh bg-ink px-6 pt-20 pb-32 text-cream">
      <header className="mx-auto max-w-5xl">
        <p className="lab-sub text-sm font-bold tracking-[0.25em] text-teal uppercase">Laboratorio</p>
        <h1 className="lab-title mt-3 font-display text-[clamp(2.8rem,8vw,6rem)] leading-[0.95] font-bold">Demos en vivo</h1>
        <p className="lab-sub mt-5 max-w-2xl text-lg text-cream/70">
          Cosas que construyo, funcionando aquí mismo: interfaces con animación, frontend con Tailwind y Angular, backend en .NET y NestJS, y bases de datos SQL Server.
        </p>
      </header>

      {LAB_CATEGORIES.map((cat) => (
      <section key={cat} className="mx-auto mt-16 max-w-5xl" aria-labelledby={`cat-${cat}`}>
      <h2 id={`cat-${cat}`} className="lab-sub font-display text-2xl font-bold text-cream/90">
        {cat} <span className="text-base font-semibold text-cream/40">· {LAB_DEMOS.filter((d) => d.category === cat).length}</span>
      </h2>
      <ul className="mt-6 grid gap-6 md:grid-cols-3" style={{ perspective: 1200 }}>
        {LAB_DEMOS.filter((d) => d.category === cat).map((d) => (
          <li key={d.slug}>
            <Link
              href={`/lab/${d.slug}`}
              className="lab-card group relative flex h-full flex-col overflow-hidden rounded-3xl p-7 ring-1 ring-white/10 transition-shadow will-change-transform hover:shadow-2xl"
              style={{ background: `linear-gradient(135deg, ${d.color}33, #1d1830 70%)`, transformStyle: "preserve-3d" }}
            >
              <span aria-hidden className="lab-emoji pointer-events-none absolute -right-4 -bottom-8 text-[9rem] opacity-30 transition-transform group-hover:scale-110">
                {d.emoji}
              </span>
              <p className="text-sm font-bold tracking-wider uppercase" style={{ color: d.color }}>
                {d.tagline}
              </p>
              <h3 className="mt-2 font-display text-2xl font-bold">{d.title}</h3>
              <p className="mt-3 text-sm text-cream/70">{d.description}</p>
              <ul className="mt-5 flex flex-wrap gap-2">
                {d.tags.map((t) => (
                  <li key={t} className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-cream/80">
                    {t}
                  </li>
                ))}
              </ul>
              <span className="mt-auto inline-flex items-center gap-2 pt-6 font-bold" style={{ color: d.color }}>
                Abrir demo <span className="transition-transform group-hover:translate-x-1">→</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      </section>
      ))}
    </main>
  );
}
