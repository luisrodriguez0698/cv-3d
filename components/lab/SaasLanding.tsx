"use client";

import { useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText);

/* Producto ficticio creado para la demo. */

const LOGOS = ["Kairo", "Tlalli", "Brisa Pay", "Nodo", "Quetzal", "Ámbar", "Pixelia", "Ruta 9"];

const FEATURES = [
  { icon: "🧠", title: "Pronóstico con IA", text: "Predice la demanda de cada producto por sucursal con 94% de precisión.", span: "md:col-span-2" },
  { icon: "⚡", title: "Tiempo real", text: "Inventario sincronizado en menos de 200 ms entre tiendas.", span: "" },
  { icon: "🔐", title: "Multi-tenant seguro", text: "Cada empresa aislada a nivel de datos, con auditoría completa.", span: "" },
  { icon: "🧾", title: "Facturación CFDI 4.0", text: "Timbrado automático al confirmar cada venta.", span: "" },
  { icon: "📈", title: "Reportes que se explican solos", text: "Pregunta en lenguaje natural: «¿qué se vendió más en diciembre?»", span: "md:col-span-2" },
];

const STEPS = [
  { title: "Conecta", text: "Importa tu catálogo desde Excel o tu ERP actual en minutos." },
  { title: "Aprende", text: "Nébula analiza 12 meses de ventas y detecta estacionalidad." },
  { title: "Actúa", text: "Recibe órdenes de compra sugeridas y alertas antes del desabasto." },
];

const PLANS = [
  { name: "Inicio", monthly: 490, features: ["1 sucursal", "5 usuarios", "Pronóstico semanal", "Soporte por correo"], featured: false },
  { name: "Pro", monthly: 1290, features: ["Hasta 10 sucursales", "Usuarios ilimitados", "Pronóstico diario con IA", "Facturación CFDI", "Soporte prioritario"], featured: true },
  { name: "Empresa", monthly: 3490, features: ["Sucursales ilimitadas", "SSO y roles avanzados", "API y webhooks", "Gerente de cuenta"], featured: false },
];

const FAQ = [
  { q: "¿Necesito cambiar mi sistema actual?", a: "No. Nébula se conecta a tu ERP o punto de venta por API o con importaciones programadas." },
  { q: "¿Mis datos están seguros?", a: "Cada empresa tiene sus datos aislados, cifrados en reposo y en tránsito, con respaldos diarios." },
  { q: "¿Puedo cancelar cuando quiera?", a: "Sí. Los planes mensuales se cancelan en un clic; los anuales se reembolsan de forma proporcional." },
  { q: "¿Cuánto tarda la implementación?", a: "La mayoría de los equipos tiene su primer pronóstico en menos de una semana." },
];

function Bars() {
  const data = [38, 52, 44, 68, 61, 79, 72, 91];
  return (
    <div className="flex h-24 items-end gap-1.5" aria-hidden>
      {data.map((v, i) => (
        <div key={i} className="saas-bar flex-1 rounded-t-md bg-gradient-to-t from-[#7c5cff] to-[#22d3ee]" style={{ height: `${v}%` }} />
      ))}
    </div>
  );
}

export default function SaasLanding() {
  const root = useRef<HTMLDivElement>(null);
  const [annual, setAnnual] = useState(true);
  const [open, setOpen] = useState<number | null>(0);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        // El texto con degradado se anima aparte: SplitText rompería el background-clip.
        const split = SplitText.create(".saas-h1-plain", { type: "words", mask: "words" });
        gsap
          .timeline({ defaults: { ease: "power4.out" } })
          .from(".saas-badge", { y: -16, autoAlpha: 0, duration: 0.6 })
          .from(split.words, { yPercent: 110, duration: 1, stagger: 0.06 }, "-=0.3")
          .from(".saas-h1-grad", { yPercent: 105, duration: 1.1, ease: "expo.out" }, "-=0.7")
          .from(".saas-sub, .saas-cta", { y: 20, autoAlpha: 0, duration: 0.7, stagger: 0.1 }, "-=0.6")
          .from(".saas-mock", { y: 80, rotateX: 18, autoAlpha: 0, duration: 1.2, transformPerspective: 1200 }, "-=0.7")
          .from(".saas-float", { scale: 0.6, autoAlpha: 0, stagger: 0.12, duration: 0.6, ease: "back.out(2)" }, "-=0.6")
          .from(".saas-bar", { scaleY: 0, transformOrigin: "bottom", stagger: 0.05, duration: 0.6 }, "-=0.8");

        gsap.to(".saas-marquee", { xPercent: -50, duration: 28, ease: "none", repeat: -1 });

        gsap.from(".saas-bento > *", { y: 50, autoAlpha: 0, stagger: 0.08, duration: 0.8, ease: "power3.out", scrollTrigger: { trigger: ".saas-bento", start: "top 80%" } });

        // Cómo funciona: la línea de progreso avanza con el scroll y cada paso se ilumina.
        gsap.fromTo(".saas-progress", { scaleY: 0 }, { scaleY: 1, ease: "none", transformOrigin: "top", scrollTrigger: { trigger: ".saas-steps", start: "top 65%", end: "bottom 55%", scrub: true } });
        gsap.utils.toArray<HTMLElement>(".saas-step").forEach((el) => {
          gsap.fromTo(el, { opacity: 0.25, x: 20 }, { opacity: 1, x: 0, scrollTrigger: { trigger: el, start: "top 70%", end: "top 45%", scrub: true } });
        });

        gsap.from(".saas-plan", { y: 60, autoAlpha: 0, stagger: 0.12, duration: 0.8, scrollTrigger: { trigger: ".saas-pricing", start: "top 75%" } });
        return () => split.revert();
      });

      // Parallax del dashboard con el ratón (respuesta directa del usuario).
      const hero = root.current?.querySelector<HTMLElement>(".saas-hero");
      if (!hero) return;
      const rx = gsap.quickTo(".saas-mock", "rotationX", { duration: 0.6, ease: "power3" });
      const ry = gsap.quickTo(".saas-mock", "rotationY", { duration: 0.6, ease: "power3" });
      const floats = gsap.utils.toArray<HTMLElement>(".saas-float").map((el, i) => ({
        x: gsap.quickTo(el, "x", { duration: 0.8, ease: "power3" }),
        y: gsap.quickTo(el, "y", { duration: 0.8, ease: "power3" }),
        k: (i + 1) * 14,
      }));
      const move = (e: PointerEvent) => {
        const r = hero.getBoundingClientRect();
        const nx = (e.clientX - r.left) / r.width - 0.5;
        const ny = (e.clientY - r.top) / r.height - 0.5;
        rx(-ny * 8);
        ry(nx * 10);
        floats.forEach((f) => {
          f.x(nx * f.k);
          f.y(ny * f.k);
        });
      };
      hero.addEventListener("pointermove", move);
      return () => hero.removeEventListener("pointermove", move);
    },
    { scope: root },
  );

  // Precios que "ruedan" al cambiar mensual/anual.
  const togglePlan = (value: boolean) => {
    setAnnual(value);
    root.current?.querySelectorAll<HTMLElement>(".saas-price").forEach((el) => {
      const monthly = Number(el.dataset.monthly);
      const to = value ? Math.round(monthly * 0.8) : monthly;
      const obj = { v: Number(el.dataset.current ?? to) };
      el.dataset.current = String(to);
      gsap.to(obj, { v: to, duration: 0.6, ease: "power2.out", onUpdate: () => (el.textContent = Math.round(obj.v).toLocaleString("es-MX")) });
    });
  };

  // Foco luminoso que sigue al cursor en las tarjetas del bento.
  const spotlight = (e: React.PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
  };

  return (
    <div ref={root} className="min-h-dvh overflow-x-hidden bg-[#07070d] text-white">
      {/* Fondo: retícula y orbes */}
      <div aria-hidden className="pointer-events-none fixed inset-0">
        <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.04)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.04)_1px,transparent_1px)] bg-[size:56px_56px] [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
        <div className="absolute -top-40 left-1/4 size-[36rem] rounded-full bg-[#7c5cff]/30 blur-[120px]" />
        <div className="absolute top-40 -right-20 size-[28rem] rounded-full bg-[#22d3ee]/20 blur-[120px]" />
      </div>

      <header className="sticky top-0 z-40 border-b border-white/5 bg-[#07070d]/70 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <span className="flex items-center gap-2 font-display text-xl font-bold">
            <span className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-[#7c5cff] to-[#22d3ee]">✦</span> Nébula
          </span>
          <nav className="hidden gap-8 text-sm text-white/70 md:flex" aria-label="Secciones">
            <a href="#producto" className="hover:text-white">Producto</a>
            <a href="#como" className="hover:text-white">Cómo funciona</a>
            <a href="#precios" className="hover:text-white">Precios</a>
            <a href="#faq" className="hover:text-white">FAQ</a>
          </nav>
          <a href="#precios" className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-[#07070d]">Prueba gratis</a>
        </div>
      </header>

      {/* Hero */}
      <section className="saas-hero relative mx-auto max-w-6xl px-6 pt-20 pb-24 text-center">
        <p className="saas-badge mx-auto inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-1.5 text-sm text-white/80">
          <span className="rounded-full bg-[#7c5cff] px-2 py-0.5 text-xs font-bold">Nuevo</span> Pronóstico de demanda con IA
        </p>
        <h1 className="saas-h1 mx-auto mt-6 max-w-4xl font-display text-[clamp(2.6rem,7vw,5.5rem)] leading-[1] font-bold">
          <span className="saas-h1-plain block">Nunca más te quedes</span>
          <span className="block overflow-hidden pb-[0.1em]">
            <span className="saas-h1-grad block bg-gradient-to-r from-[#a78bfa] via-[#22d3ee] to-[#a78bfa] bg-clip-text text-transparent">sin inventario</span>
          </span>
        </h1>
        <p className="saas-sub mx-auto mt-6 max-w-2xl text-lg text-white/65">Nébula predice qué vas a vender, cuánto y dónde, para que compres lo justo y vendas más.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <div className="saas-cta">
            <a href="#precios" className="inline-block rounded-full bg-gradient-to-r from-[#7c5cff] to-[#22d3ee] px-7 py-3.5 font-semibold shadow-[0_0_40px_-8px_#7c5cff] transition hover:shadow-[0_0_60px_-6px_#7c5cff]">
              Empezar 14 días gratis
            </a>
          </div>
          <div className="saas-cta">
            <a href="#como" className="inline-block rounded-full border border-white/15 px-7 py-3.5 font-semibold text-white/85 transition hover:bg-white/5">
              Ver cómo funciona ▸
            </a>
          </div>
        </div>

        {/* Dashboard de producto */}
        <div className="relative mx-auto mt-16 max-w-4xl [perspective:1200px]">
          <div className="saas-mock rounded-2xl border border-white/10 bg-white/[0.04] p-4 text-left shadow-2xl backdrop-blur-xl will-change-transform sm:p-6">
            <div className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-[#ff5f57]" />
              <span className="size-2.5 rounded-full bg-[#febc2e]" />
              <span className="size-2.5 rounded-full bg-[#28c840]" />
              <span className="ml-3 text-xs text-white/40">app.nebula.mx / pronósticos</span>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl bg-white/5 p-4 sm:col-span-2">
                <p className="text-xs text-white/50">Demanda proyectada · próximas 8 semanas</p>
                <p className="mt-1 font-display text-2xl font-bold">+18.4%</p>
                <div className="mt-3">
                  <Bars />
                </div>
              </div>
              <div className="space-y-3">
                {[
                  ["Stock en riesgo", "12 SKU", "#f87171"],
                  ["Ahorro estimado", "$184k", "#34d399"],
                  ["Precisión del modelo", "94.2%", "#a78bfa"],
                ].map(([l, v, c]) => (
                  <div key={l} className="rounded-xl bg-white/5 p-3">
                    <p className="text-xs text-white/50">{l}</p>
                    <p className="font-display text-xl font-bold" style={{ color: c }}>
                      {v}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="saas-float absolute -top-6 -left-4 hidden rounded-xl border border-white/10 bg-[#12121c]/90 px-4 py-3 text-left text-sm shadow-xl backdrop-blur sm:block">
            🔔 <b>Reabastece</b> café 340 g<br />
            <span className="text-white/50">antes del viernes</span>
          </div>
          <div className="saas-float absolute -right-4 -bottom-6 hidden rounded-xl border border-white/10 bg-[#12121c]/90 px-4 py-3 text-left text-sm shadow-xl backdrop-blur sm:block">
            ✅ Orden de compra <b>#2291</b> creada
          </div>
        </div>
      </section>

      {/* Logos */}
      <section className="border-y border-white/5 py-8" aria-label="Empresas que confían en Nébula">
        <p className="mb-5 text-center text-xs tracking-[0.25em] text-white/40 uppercase">Más de 1,200 negocios ya confían en Nébula</p>
        <div className="overflow-hidden [mask-image:linear-gradient(90deg,transparent,black_15%,black_85%,transparent)]">
          <div className="saas-marquee flex w-max gap-16 font-display text-2xl font-bold text-white/35">
            {[...LOGOS, ...LOGOS].map((l, i) => (
              <span key={i}>{l}</span>
            ))}
          </div>
        </div>
      </section>

      {/* Bento */}
      <section id="producto" className="mx-auto max-w-6xl px-6 py-28">
        <h2 className="max-w-2xl font-display text-4xl font-bold md:text-5xl">Todo lo que tu operación necesita, en un solo lugar.</h2>
        <div className="saas-bento mt-12 grid gap-4 md:grid-cols-3">
          {FEATURES.map((f) => (
            <article
              key={f.title}
              onPointerMove={spotlight}
              className={`group relative overflow-hidden rounded-3xl border border-white/10 bg-white/[0.03] p-7 ${f.span}`}
            >
              <div aria-hidden className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" style={{ background: "radial-gradient(400px circle at var(--mx) var(--my), rgba(124,92,255,0.25), transparent 60%)" }} />
              <p className="relative text-3xl">{f.icon}</p>
              <h3 className="relative mt-4 font-display text-xl font-bold">{f.title}</h3>
              <p className="relative mt-2 text-white/60">{f.text}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Cómo funciona */}
      <section id="como" className="saas-steps mx-auto grid max-w-6xl gap-12 px-6 py-20 md:grid-cols-2">
        <div className="md:sticky md:top-32 md:self-start">
          <p className="text-sm font-semibold tracking-widest text-[#22d3ee] uppercase">Cómo funciona</p>
          <h2 className="mt-3 font-display text-4xl font-bold md:text-5xl">De tus datos a decisiones en 3 pasos.</h2>
        </div>
        <ol className="relative space-y-16 pl-10">
          <span aria-hidden className="absolute top-2 bottom-2 left-3 w-px bg-white/10" />
          <span aria-hidden className="saas-progress absolute top-2 bottom-2 left-3 w-px bg-gradient-to-b from-[#7c5cff] to-[#22d3ee]" />
          {STEPS.map((s, i) => (
            <li key={s.title} className="saas-step relative">
              <span className="absolute top-1 -left-10 grid size-7 place-items-center rounded-full bg-gradient-to-br from-[#7c5cff] to-[#22d3ee] text-sm font-bold">{i + 1}</span>
              <h3 className="font-display text-3xl font-bold">{s.title}</h3>
              <p className="mt-2 text-lg text-white/60">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Precios */}
      <section id="precios" className="saas-pricing mx-auto max-w-6xl px-6 py-28 text-center">
        <h2 className="font-display text-4xl font-bold md:text-5xl">Precios simples, sin sorpresas</h2>
        <div role="group" aria-label="Periodo de facturación" className="mx-auto mt-8 inline-flex rounded-full border border-white/10 bg-white/5 p-1 text-sm font-semibold">
          <button type="button" aria-pressed={!annual} onClick={() => togglePlan(false)} className={`rounded-full px-5 py-2 transition ${!annual ? "bg-white text-[#07070d]" : "text-white/70"}`}>
            Mensual
          </button>
          <button type="button" aria-pressed={annual} onClick={() => togglePlan(true)} className={`rounded-full px-5 py-2 transition ${annual ? "bg-white text-[#07070d]" : "text-white/70"}`}>
            Anual <span className="text-[#34d399]">−20%</span>
          </button>
        </div>
        <div className="mt-12 grid gap-6 text-left md:grid-cols-3">
          {PLANS.map((p) => (
            <div key={p.name} className="saas-plan">
              <article className={`relative flex h-full flex-col rounded-3xl p-8 ${p.featured ? "bg-gradient-to-b from-[#7c5cff]/30 to-white/[0.03] ring-2 ring-[#7c5cff]" : "border border-white/10 bg-white/[0.03]"}`}>
                {p.featured && <span className="absolute -top-3 left-8 rounded-full bg-[#7c5cff] px-3 py-1 text-xs font-bold">Más popular</span>}
                <h3 className="font-display text-xl font-bold">{p.name}</h3>
                <p className="mt-4 flex items-baseline gap-1">
                  <span className="font-display text-5xl font-bold">
                    $<span className="saas-price" data-monthly={p.monthly} data-current={Math.round(p.monthly * 0.8)}>
                      {Math.round(p.monthly * 0.8).toLocaleString("es-MX")}
                    </span>
                  </span>
                  <span className="text-white/50">MXN / mes</span>
                </p>
                <p className="mt-1 text-xs text-white/40">{annual ? "Facturado anualmente" : "Facturado mes a mes"}</p>
                <ul className="mt-6 flex-1 space-y-2.5 text-white/75">
                  {p.features.map((f) => (
                    <li key={f} className="flex gap-2">
                      <span className="text-[#34d399]">✓</span> {f}
                    </li>
                  ))}
                </ul>
                <a href="#" onClick={(e) => e.preventDefault()} className={`mt-8 block rounded-full py-3 text-center font-semibold transition ${p.featured ? "bg-white text-[#07070d] hover:bg-white/90" : "border border-white/15 hover:bg-white/5"}`}>
                  Elegir {p.name}
                </a>
              </article>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto max-w-3xl px-6 pb-28">
        <h2 className="text-center font-display text-4xl font-bold">Preguntas frecuentes</h2>
        <div className="mt-10 divide-y divide-white/10 rounded-3xl border border-white/10 bg-white/[0.03]">
          {FAQ.map((f, i) => (
            <div key={f.q}>
              <h3>
                <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)} className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left font-semibold">
                  {f.q}
                  <span className={`text-xl text-[#a78bfa] transition-transform ${open === i ? "rotate-45" : ""}`} aria-hidden>
                    +
                  </span>
                </button>
              </h3>
              <div className={`grid px-6 transition-all duration-300 ${open === i ? "grid-rows-[1fr] pb-5 opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
                <p className="overflow-hidden text-white/60">{f.a}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="px-6 pb-24">
        <div className="relative mx-auto max-w-5xl overflow-hidden rounded-[2rem] p-[1px]">
          <div aria-hidden className="absolute inset-[-50%] animate-[spin_8s_linear_infinite] bg-[conic-gradient(from_0deg,#7c5cff,#22d3ee,#a78bfa,#7c5cff)]" />
          <div className="relative rounded-[2rem] bg-[#0b0b14] px-8 py-16 text-center">
            <h2 className="font-display text-4xl font-bold md:text-5xl">Empieza a vender con certeza</h2>
            <p className="mt-4 text-white/60">14 días gratis. Sin tarjeta de crédito.</p>
            <a href="#precios" className="mt-8 inline-block rounded-full bg-white px-8 py-4 font-semibold text-[#07070d]">Crear cuenta gratis</a>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/5 px-6 py-10 pb-24 text-center text-sm text-white/40">Producto y empresas ficticios · demo de landing con Next.js, Tailwind y GSAP</footer>
    </div>
  );
}
