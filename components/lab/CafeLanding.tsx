"use client";

import { useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText);

/* Marca ficticia creada para la demo. */
const C = { cream: "#f6efe6", coffee: "#2e1c13", roast: "#5a3523", clay: "#c8743a", leaf: "#2f5d46", mist: "#e6dccd" };

const STATS = [
  { value: 1600, suffix: " m", label: "de altitud en la sierra" },
  { value: 42, suffix: "", label: "familias productoras" },
  { value: 100, suffix: "%", label: "café arábica de sombra" },
  { value: 72, suffix: " h", label: "de fermentación controlada" },
];

const STEPS = [
  { n: "01", title: "Cultivo", text: "Cafetos bajo sombra de árboles nativos, entre neblina y suelos volcánicos.", icon: "🌱" },
  { n: "02", title: "Cosecha", text: "Recolección a mano, cereza por cereza, solo en su punto exacto de madurez.", icon: "🍒" },
  { n: "03", title: "Secado", text: "Camas africanas al sol durante tres semanas, volteando el grano cada hora.", icon: "☀️" },
  { n: "04", title: "Tueste", text: "Lotes pequeños con perfil medio para resaltar notas de cacao y panela.", icon: "🔥" },
];

const PRODUCTS = [
  { name: "Altura Clásico", notes: "Cacao · Panela · Nuez", price: 189, color: C.clay },
  { name: "Reserva Nublada", notes: "Frutos rojos · Miel · Floral", price: 249, color: C.leaf },
  { name: "Espresso Volcán", notes: "Chocolate amargo · Caramelo", price: 219, color: C.roast },
];

const REVIEWS = [
  { quote: "El mejor café que he probado en años. Se siente el cuidado en cada taza.", who: "Mariana R.", where: "CDMX" },
  { quote: "Lo uso en mi cafetería y los clientes preguntan por él todos los días.", who: "Jorge P.", where: "Guadalajara" },
  { quote: "Llegó en dos días y el aroma al abrir la bolsa es increíble.", who: "Sofía L.", where: "Monterrey" },
];

function Bag({ color, label }: { color: string; label: string }) {
  return (
    <svg viewBox="0 0 120 160" className="h-44 w-auto drop-shadow-xl" aria-hidden>
      <path d="M20 30 L100 30 L108 150 Q60 158 12 150 Z" fill={color} />
      <path d="M20 30 L30 10 L90 10 L100 30 Z" fill={color} opacity="0.75" />
      <rect x="22" y="22" width="76" height="6" fill="#fff" opacity="0.25" />
      <circle cx="60" cy="88" r="26" fill={C.cream} />
      <text x="60" y="84" textAnchor="middle" fontSize="9" fontWeight="700" fill={C.coffee}>
        ALTURA
      </text>
      <text x="60" y="97" textAnchor="middle" fontSize="6" fill={C.coffee}>
        {label}
      </text>
    </svg>
  );
}

export default function CafeLanding() {
  const root = useRef<HTMLDivElement>(null);
  const [cart, setCart] = useState(0);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add("(prefers-reduced-motion: no-preference)", () => {
        // Hero: texto dividido + entrada escalonada.
        const split = SplitText.create(".hero-h", { type: "words,chars", mask: "chars" });
        gsap
          .timeline({ defaults: { ease: "power4.out" } })
          .from(".hero-kicker", { y: 20, autoAlpha: 0, duration: 0.6 })
          .from(split.chars, { yPercent: 110, duration: 1, stagger: 0.018 }, "-=0.2")
          .from(".hero-p, .hero-cta", { y: 24, autoAlpha: 0, duration: 0.7, stagger: 0.12 }, "-=0.6")
          .from(".hero-bag", { y: 120, rotate: -14, autoAlpha: 0, duration: 1.2, ease: "back.out(1.4)" }, "-=0.9");

        // Parallax de montañas y granos con el scroll.
        gsap.utils.toArray<HTMLElement>("[data-depth]").forEach((el) => {
          gsap.to(el, {
            yPercent: Number(el.dataset.depth) * 30,
            ease: "none",
            scrollTrigger: { trigger: ".hero", start: "top top", end: "bottom top", scrub: true },
          });
        });
        gsap.to(".hero-bag", { rotate: 8, y: -60, ease: "none", scrollTrigger: { trigger: ".hero", start: "top top", end: "bottom top", scrub: true } });

        // Cinta infinita.
        gsap.to(".marquee-track", { xPercent: -50, duration: 22, ease: "none", repeat: -1 });

        // Contadores que suben al entrar en pantalla.
        gsap.utils.toArray<HTMLElement>(".stat-num").forEach((el) => {
          const target = Number(el.dataset.value);
          const obj = { v: 0 };
          gsap.to(obj, {
            v: target,
            duration: 2,
            ease: "power2.out",
            scrollTrigger: { trigger: el, start: "top 85%", once: true },
            onUpdate: () => (el.textContent = Math.round(obj.v).toLocaleString("es-MX")),
          });
        });

        // Proceso: sección fijada con desplazamiento horizontal.
        const track = document.querySelector<HTMLElement>(".process-track");
        if (track) {
          const scrollTween = gsap.to(track, {
            x: () => -(track.scrollWidth - window.innerWidth),
            ease: "none",
            scrollTrigger: { trigger: ".process", pin: true, scrub: 1, end: () => `+=${track.scrollWidth - window.innerWidth}`, invalidateOnRefresh: true },
          });
          gsap.utils.toArray<HTMLElement>(".process-card").forEach((card) => {
            gsap.from(card.querySelectorAll(".pc-anim"), {
              y: 50,
              autoAlpha: 0,
              stagger: 0.1,
              scrollTrigger: { trigger: card, containerAnimation: scrollTween, start: "left 75%" },
            });
          });
        }

        // Tarjetas de producto y reseñas.
        gsap.from(".product", { y: 80, autoAlpha: 0, stagger: 0.15, duration: 0.9, ease: "power3.out", scrollTrigger: { trigger: ".products", start: "top 75%" } });
        gsap.from(".review", { scale: 0.9, autoAlpha: 0, stagger: 0.12, duration: 0.7, scrollTrigger: { trigger: ".reviews", start: "top 80%" } });

        // CTA final: el fondo se "llena" con el scroll.
        gsap.fromTo(".cta-fill", { clipPath: "circle(0% at 50% 100%)" }, { clipPath: "circle(150% at 50% 100%)", ease: "none", scrollTrigger: { trigger: ".cta", start: "top 90%", end: "top 20%", scrub: true } });

        return () => split.revert();
      });
    },
    { scope: root },
  );

  // Animación de "agregar al carrito": el grano vuela hasta el contador.
  const addToCart = (e: React.MouseEvent<HTMLButtonElement>) => {
    setCart((c) => c + 1);
    const target = root.current?.querySelector(".cart-badge");
    if (!target || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const from = e.currentTarget.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    const bean = document.createElement("div");
    bean.textContent = "☕";
    bean.style.cssText = `position:fixed;left:${from.left + from.width / 2}px;top:${from.top}px;z-index:70;font-size:28px;pointer-events:none`;
    document.body.appendChild(bean);
    gsap
      .timeline({ onComplete: () => bean.remove() })
      .to(bean, { x: to.left - from.left - from.width / 2, duration: 0.8, ease: "power1.inOut" }, 0)
      .to(bean, { y: to.top - from.top, duration: 0.8, ease: "back.in(2)" }, 0)
      .to(bean, { scale: 0.3, autoAlpha: 0, duration: 0.2 }, 0.65)
      .fromTo(target, { scale: 1.6 }, { scale: 1, duration: 0.4, ease: "back.out(3)" }, 0.75);
  };

  return (
    <div ref={root} style={{ background: C.cream, color: C.coffee }} className="font-sans">
      {/* Barra superior */}
      <header className="fixed inset-x-0 top-0 z-50 flex items-center justify-between px-6 py-4 backdrop-blur-md" style={{ background: `${C.cream}cc` }}>
        <span className="font-display text-2xl font-bold tracking-tight">
          altura<span style={{ color: C.clay }}>.</span>
        </span>
        <nav className="hidden gap-8 text-sm font-semibold md:flex" aria-label="Secciones">
          <a href="#origen">Origen</a>
          <a href="#proceso">Proceso</a>
          <a href="#tienda">Tienda</a>
        </nav>
        <span className="flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold text-white" style={{ background: C.coffee }}>
          Carrito <span className="cart-badge grid size-6 place-items-center rounded-full text-xs" style={{ background: C.clay }} aria-live="polite">{cart}</span>
        </span>
      </header>

      {/* Hero */}
      <section className="hero relative flex min-h-dvh items-center overflow-hidden px-6 pt-24">
        <svg aria-hidden className="absolute inset-x-0 bottom-0 w-full" viewBox="0 0 1440 520" preserveAspectRatio="none" style={{ height: "60%" }}>
          <path data-depth="0.4" d="M0 300 L220 140 L420 260 L640 90 L860 240 L1080 120 L1300 230 L1440 170 L1440 520 L0 520 Z" fill={C.mist} />
          <path data-depth="0.8" d="M0 380 L180 250 L360 340 L600 210 L820 330 L1040 230 L1260 320 L1440 260 L1440 520 L0 520 Z" fill="#cbbba5" />
          <path data-depth="1.3" d="M0 450 L240 340 L480 420 L720 330 L960 430 L1200 350 L1440 420 L1440 520 L0 520 Z" fill={C.leaf} />
        </svg>
        {[...Array(6)].map((_, i) => (
          <span key={i} data-depth={String(-1 - (i % 3))} aria-hidden className="absolute text-3xl" style={{ left: `${8 + i * 16}%`, top: `${18 + ((i * 37) % 50)}%`, opacity: 0.35 }}>
            🫘
          </span>
        ))}

        <div className="relative z-10 mx-auto grid w-full max-w-6xl items-center gap-10 md:grid-cols-[1.4fr_1fr]">
          <div>
            <p className="hero-kicker text-sm font-bold tracking-[0.3em] uppercase" style={{ color: C.clay }}>
              Sierra Madre de Chiapas
            </p>
            <h1 className="hero-h mt-4 font-display text-[clamp(2.8rem,7vw,6rem)] leading-[0.95] font-bold">Café de altura, cultivado entre nubes.</h1>
            <p className="hero-p mt-6 max-w-lg text-lg opacity-80">Granos de especialidad de pequeños productores, tostados por lotes y enviados frescos a tu puerta.</p>
            <div className="hero-cta mt-8 flex flex-wrap gap-3">
              <a href="#tienda" className="rounded-full px-7 py-3.5 font-bold text-white shadow-lg transition hover:-translate-y-0.5" style={{ background: C.clay }}>
                Comprar café
              </a>
              <a href="#proceso" className="rounded-full border-2 px-7 py-3.5 font-bold" style={{ borderColor: C.coffee }}>
                Nuestro proceso
              </a>
            </div>
          </div>
          <div className="hero-bag hidden justify-center md:flex">
            <div className="scale-150">
              <Bag color={C.clay} label="CLÁSICO" />
            </div>
          </div>
        </div>
      </section>

      {/* Cinta */}
      <div className="overflow-hidden py-5 text-white" style={{ background: C.coffee }} aria-hidden>
        <div className="marquee-track flex w-max gap-12 font-display text-2xl font-bold whitespace-nowrap">
          {[...Array(2)].map((_, k) => (
            <span key={k} className="flex gap-12">
              {["Orgánico", "Comercio justo", "1,600 msnm", "Tueste artesanal", "Envío en 48 h", "Arábica de sombra"].map((t) => (
                <span key={t} className="flex items-center gap-12">
                  {t} <span style={{ color: C.clay }}>✦</span>
                </span>
              ))}
            </span>
          ))}
        </div>
      </div>

      {/* Cifras */}
      <section id="origen" className="mx-auto max-w-6xl px-6 py-28">
        <h2 className="max-w-2xl font-display text-4xl font-bold md:text-5xl">Un origen que se nota en la taza.</h2>
        <dl className="mt-14 grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          {STATS.map((s) => (
            <div key={s.label} className="border-t-2 pt-5" style={{ borderColor: C.clay }}>
              <dt className="sr-only">{s.label}</dt>
              <dd className="font-display text-6xl font-bold">
                <span className="stat-num" data-value={s.value}>
                  {s.value.toLocaleString("es-MX")}
                </span>
                {s.suffix}
              </dd>
              <dd className="mt-2 opacity-70">{s.label}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Proceso horizontal */}
      <section id="proceso" className="process overflow-hidden" style={{ background: C.coffee, color: C.cream }}>
        <div className="process-track flex h-dvh w-max items-center gap-8 px-[8vw]">
          <div className="w-[70vw] shrink-0 md:w-[40vw]">
            <p className="text-sm font-bold tracking-[0.3em] uppercase" style={{ color: C.clay }}>
              Proceso
            </p>
            <h2 className="mt-4 font-display text-5xl font-bold md:text-7xl">De la semilla a tu taza →</h2>
          </div>
          {STEPS.map((s) => (
            <article key={s.n} className="process-card flex h-[60vh] w-[78vw] shrink-0 flex-col justify-between rounded-[2rem] p-10 md:w-[34vw]" style={{ background: "#ffffff10" }}>
              <span className="pc-anim text-7xl">{s.icon}</span>
              <div>
                <p className="pc-anim font-display text-6xl font-bold opacity-30">{s.n}</p>
                <h3 className="pc-anim mt-2 font-display text-4xl font-bold">{s.title}</h3>
                <p className="pc-anim mt-3 text-lg opacity-75">{s.text}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Tienda */}
      <section id="tienda" className="products mx-auto max-w-6xl px-6 py-28">
        <h2 className="font-display text-4xl font-bold md:text-5xl">Elige tu tueste</h2>
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {PRODUCTS.map((p) => (
            <div key={p.name} className="product">
            <article className="group flex h-full flex-col items-center rounded-[2rem] p-8 text-center transition hover:-translate-y-2 hover:shadow-2xl" style={{ background: C.mist }}>
              <div className="transition-transform duration-500 group-hover:-rotate-6 group-hover:scale-105">
                <Bag color={p.color} label={p.name.split(" ")[1]!.toUpperCase()} />
              </div>
              <h3 className="mt-6 font-display text-2xl font-bold">{p.name}</h3>
              <p className="mt-1 text-sm opacity-70">{p.notes}</p>
              <p className="mt-4 font-display text-3xl font-bold">${p.price} <span className="text-sm font-normal opacity-60">MXN · 340 g</span></p>
              <button type="button" onClick={addToCart} className="mt-6 w-full rounded-full py-3 font-bold text-white transition active:scale-95" style={{ background: C.coffee }}>
                Agregar al carrito
              </button>
            </article>
            </div>
          ))}
        </div>
      </section>

      {/* Reseñas */}
      <section className="reviews px-6 pb-28">
        <div className="mx-auto grid max-w-6xl gap-6 md:grid-cols-3">
          {REVIEWS.map((r) => (
            <figure key={r.who} className="review rounded-[2rem] border-2 p-8" style={{ borderColor: C.mist }}>
              <p aria-hidden style={{ color: C.clay }}>★★★★★</p>
              <blockquote className="mt-3 text-lg">“{r.quote}”</blockquote>
              <figcaption className="mt-4 text-sm font-bold opacity-70">
                {r.who} · {r.where}
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="cta relative overflow-hidden px-6 py-36 text-center">
        <div className="cta-fill absolute inset-0" style={{ background: C.clay }} aria-hidden />
        <div className="relative">
          <h2 className="font-display text-5xl font-bold text-white md:text-7xl">¿Una taza?</h2>
          <p className="mt-4 text-lg text-white/85">Suscríbete y recibe tu café recién tostado cada mes.</p>
          <a href="#tienda" className="mt-8 inline-block rounded-full bg-white px-8 py-4 font-bold" style={{ color: C.coffee }}>
            Empezar suscripción
          </a>
        </div>
      </section>

      <footer className="px-6 py-10 pb-24 text-center text-sm opacity-60">Marca ficticia creada como demo de diseño y animación · Next.js + Tailwind + GSAP</footer>
    </div>
  );
}
