"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText);

/* Resort ficticio creado para la demo. Las "fotos" son ilustraciones SVG/CSS: sin imágenes externas. */
const C = { ivory: "#f5f0e6", forest: "#173a2c", moss: "#2f6b4f", gold: "#c6a15b", ink: "#14201a", sand: "#e7dcc6" };
const SERIF = "'Cormorant Garamond', 'Playfair Display', Georgia, serif";

const SUITES = [
  { name: "Suite Ceiba", size: "62 m²", guests: 2, price: 6800, palette: ["#1f4d3a", "#3f7d5c", "#c6a15b"], perks: ["Terraza con alberca", "Vista al cañón", "Tina de piedra"] },
  { name: "Villa Jaguar", size: "110 m²", guests: 4, price: 11900, palette: ["#2a1f14", "#6b4a2b", "#d9a65b"], perks: ["Alberca privada", "2 recámaras", "Mayordomo"] },
  { name: "Casa del Río", size: "78 m²", guests: 3, price: 8400, palette: ["#123341", "#2d6d7d", "#9fd0cf"], perks: ["Muelle propio", "Hamaca sobre el río", "Desayuno incluido"] },
  { name: "Nido del Quetzal", size: "48 m²", guests: 2, price: 5200, palette: ["#24341f", "#5c7a3a", "#e3c77d"], perks: ["Entre las copas", "Observatorio de aves", "Baño exterior"] },
];

const EXPERIENCES = [
  { title: "Temazcal al amanecer", text: "Ceremonia de vapor guiada por una curandera tsotsil, con hierbas de la selva.", color: "#7a3e2b", icon: "🔥" },
  { title: "Cascadas secretas", text: "Caminata de 3 horas hasta pozas de agua turquesa que no aparecen en los mapas.", color: "#1f5d63", icon: "💧" },
  { title: "Cocina de humo", text: "Clase privada de mole y tamales con el chef, en cocina de leña.", color: "#6b4a2b", icon: "🌶️" },
  { title: "Cielo sin luces", text: "Observación de estrellas desde la plataforma del bosque, con telescopio.", color: "#1d2447", icon: "✨" },
];

function SuiteArt({ palette }: { palette: string[] }) {
  const [a, b, c] = palette;
  return (
    <svg viewBox="0 0 400 260" className="h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <rect width="400" height="260" fill={b} />
      <circle cx="300" cy="70" r="34" fill={c} opacity="0.9" />
      <path d="M0 170 Q100 120 200 160 T400 150 V260 H0Z" fill={a} />
      <path d="M0 200 Q120 170 240 205 T400 195 V260 H0Z" fill={a} opacity="0.85" />
      <rect x="120" y="150" width="160" height="70" fill={C.ivory} opacity="0.92" />
      <path d="M110 152 L200 110 L290 152Z" fill={c} />
      <rect x="185" y="180" width="30" height="40" fill={a} />
      {[30, 70, 330, 365].map((x) => (
        <g key={x}>
          <rect x={x} y="150" width="6" height="60" fill={a} />
          <circle cx={x + 3} cy="140" r="22" fill={a} opacity="0.9" />
        </g>
      ))}
    </svg>
  );
}

export default function ResortLanding() {
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [booking, setBooking] = useState({ checkIn: "", checkOut: "", guests: 2 });
  const [result, setResult] = useState<string | null>(null);
  // Encabezado sólido al salir de la portada.
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > window.innerHeight - 90);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        const split = SplitText.create(".rs-title", { type: "lines", mask: "lines" });
        gsap
          .timeline({ defaults: { ease: "expo.out" } })
          .fromTo(".rs-hero-art", { clipPath: "inset(18% 18% 18% 18% round 40px)", scale: 1.15 }, { clipPath: "inset(0% 0% 0% 0% round 0px)", scale: 1, duration: 1.8 })
          .from(split.lines, { yPercent: 110, duration: 1.2, stagger: 0.12 }, "-=1.2")
          .from(".rs-kicker, .rs-booking", { y: 30, autoAlpha: 0, duration: 0.9, stagger: 0.15 }, "-=0.9");

        // Capas de la ilustración del hero con parallax.
        gsap.utils.toArray<HTMLElement>("[data-speed]").forEach((el) => {
          gsap.to(el, { yPercent: Number(el.dataset.speed) * 25, ease: "none", scrollTrigger: { trigger: ".rs-hero", start: "top top", end: "bottom top", scrub: true } });
        });

        // Texto de introducción que se ilumina palabra por palabra.
        const intro = SplitText.create(".rs-intro", { type: "words" });
        gsap.fromTo(intro.words, { opacity: 0.15 }, { opacity: 1, stagger: 0.05, ease: "none", scrollTrigger: { trigger: ".rs-intro", start: "top 80%", end: "bottom 45%", scrub: true } });

        // Experiencias: tarjetas que se apilan unas sobre otras.
        const cards = gsap.utils.toArray<HTMLElement>(".rs-exp");
        cards.forEach((card, i) => {
          if (i === cards.length - 1) return;
          gsap.to(card, {
            scale: 0.9 + i * 0.02,
            opacity: 0.6,
            ease: "none",
            scrollTrigger: { trigger: cards[i + 1], start: "top bottom", end: "top 20%", scrub: true },
          });
        });

        gsap.from(".rs-gallery > *", { y: 60, autoAlpha: 0, stagger: 0.08, duration: 0.9, ease: "power3.out", scrollTrigger: { trigger: ".rs-gallery", start: "top 80%" } });
        return () => {
          split.revert();
          intro.revert();
        };
      });
    },
    { scope: root },
  );

  // Carrusel arrastrable de suites (ratón o dedo) + flechas.
  const drag = useRef<{ x: number; left: number } | null>(null);
  const scrollBy = (dir: 1 | -1) => track.current?.scrollBy({ left: dir * 380, behavior: "smooth" });

  const search = (e: React.FormEvent) => {
    e.preventDefault();
    if (!booking.checkIn || !booking.checkOut) {
      setResult("Elige fecha de llegada y de salida.");
      return;
    }
    const nights = Math.round((new Date(booking.checkOut).getTime() - new Date(booking.checkIn).getTime()) / 86_400_000);
    if (nights <= 0) {
      setResult("La salida debe ser después de la llegada.");
      return;
    }
    const available = SUITES.filter((s) => s.guests >= booking.guests);
    const from = Math.min(...available.map((s) => s.price)) * nights;
    setResult(
      available.length
        ? `${available.length} suites disponibles para ${nights} noche${nights > 1 ? "s" : ""} · desde $${from.toLocaleString("es-MX")} MXN`
        : "No hay suites para ese número de huéspedes. Prueba con menos personas.",
    );
    gsap.fromTo(".rs-result", { y: 10, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.4 });
  };

  const field = "w-full bg-transparent text-base outline-none [color-scheme:light]";

  return (
    <div ref={root} style={{ background: C.ivory, color: C.ink }}>
      <header className={`fixed inset-x-0 top-0 z-50 flex items-center justify-between px-6 transition-all duration-500 ${solid ? "bg-[#f5f0e6]/90 py-3 text-[#14201a] shadow-sm backdrop-blur" : "py-5 text-white"}`}>
        <span className="text-2xl tracking-[0.3em] uppercase" style={{ fontFamily: SERIF }}>
          Selva Alta
        </span>
        <nav className="hidden gap-8 text-sm tracking-widest uppercase md:flex" aria-label="Secciones">
          <a href="#suites">Suites</a>
          <a href="#experiencias">Experiencias</a>
          <a href="#galeria">Galería</a>
        </nav>
      </header>

      {/* Hero */}
      <section className="rs-hero relative h-dvh min-h-[640px] overflow-hidden">
        <div className="rs-hero-art absolute inset-0" style={{ background: `linear-gradient(180deg, #e9b77a 0%, #d98a5b 30%, ${C.moss} 70%)` }}>
          <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden>
            <circle data-speed="-0.4" cx="1050" cy="260" r="90" fill="#fbe3b5" opacity="0.9" />
            <path data-speed="0.3" d="M0 520 L180 360 L360 470 L560 300 L760 450 L980 320 L1200 460 L1440 340 V900 H0Z" fill="#7a8f6a" opacity="0.8" />
            <path data-speed="0.6" d="M0 620 L220 480 L420 590 L660 460 L900 600 L1140 480 L1440 600 V900 H0Z" fill="#3f6b4c" />
            <g data-speed="1">
              <path d="M0 760 Q360 640 720 740 T1440 720 V900 H0Z" fill={C.forest} />
              {Array.from({ length: 14 }, (_, i) => (
                <g key={i} transform={`translate(${i * 110 + 20}, ${700 + (i % 3) * 25})`}>
                  <rect x="-4" y="0" width="8" height="90" fill="#0f261c" />
                  <path d="M0 -10 Q-60 10 -70 50 Q-20 20 0 20 Q20 20 70 50 Q60 10 0 -10Z" fill="#12301f" />
                  <path d="M0 -30 Q-45 -10 -50 25 Q-10 0 0 0 Q10 0 50 25 Q45 -10 0 -30Z" fill="#1a3d28" />
                </g>
              ))}
            </g>
          </svg>
          <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-transparent to-black/45" />
        </div>

        <div className="relative z-10 flex h-full flex-col justify-end px-6 pb-10 text-white md:px-12">
          <p className="rs-kicker text-sm tracking-[0.4em] uppercase">Chiapas · México</p>
          <h1 className="rs-title mt-4 max-w-4xl text-[clamp(3rem,9vw,8rem)] leading-[0.9] font-light" style={{ fontFamily: SERIF }}>
            Donde la selva
            <br />
            <em>te recibe</em>
          </h1>

          {/* Buscador de disponibilidad */}
          <form onSubmit={search} className="rs-booking mt-10 grid max-w-4xl gap-px overflow-hidden rounded-2xl bg-white/20 text-sm backdrop-blur-md md:grid-cols-[1fr_1fr_1fr_auto]" style={{ color: C.ink }}>
            <label className="bg-white/90 px-5 py-3">
              <span className="block text-[10px] font-bold tracking-widest uppercase opacity-60">Llegada</span>
              <input type="date" className={field} value={booking.checkIn} onChange={(e) => setBooking({ ...booking, checkIn: e.target.value })} />
            </label>
            <label className="bg-white/90 px-5 py-3">
              <span className="block text-[10px] font-bold tracking-widest uppercase opacity-60">Salida</span>
              <input type="date" className={field} value={booking.checkOut} onChange={(e) => setBooking({ ...booking, checkOut: e.target.value })} />
            </label>
            <label className="bg-white/90 px-5 py-3">
              <span className="block text-[10px] font-bold tracking-widest uppercase opacity-60">Huéspedes</span>
              <select className={field} value={booking.guests} onChange={(e) => setBooking({ ...booking, guests: Number(e.target.value) })}>
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? "adulto" : "adultos"}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="px-8 py-4 font-semibold tracking-widest text-white uppercase transition hover:brightness-110" style={{ background: C.gold }}>
              Ver disponibilidad
            </button>
          </form>
          {result && (
            <p className="rs-result mt-3 w-fit rounded-xl bg-black/40 px-4 py-2 text-sm backdrop-blur" role="status">
              {result}
            </p>
          )}
        </div>
      </section>

      {/* Intro */}
      <section className="mx-auto max-w-5xl px-6 py-32">
        <p className="rs-intro text-[clamp(1.8rem,4vw,3.2rem)] leading-tight" style={{ fontFamily: SERIF }}>
          Doce suites escondidas entre ceibas centenarias, a dos horas de la ciudad y a un mundo de distancia. Aquí el lujo es el silencio, el agua y el tiempo.
        </p>
      </section>

      {/* Suites */}
      <section id="suites" className="pb-28">
        <div className="mx-auto flex max-w-6xl items-end justify-between gap-6 px-6">
          <h2 className="text-5xl md:text-6xl" style={{ fontFamily: SERIF }}>
            Suites
          </h2>
          <div className="flex gap-2">
            <button type="button" onClick={() => scrollBy(-1)} aria-label="Suites anteriores" className="grid size-12 place-items-center rounded-full border transition hover:bg-black/5" style={{ borderColor: C.ink }}>
              ←
            </button>
            <button type="button" onClick={() => scrollBy(1)} aria-label="Suites siguientes" className="grid size-12 place-items-center rounded-full text-white transition hover:brightness-110" style={{ background: C.ink }}>
              →
            </button>
          </div>
        </div>
        <div
          ref={track}
          className="mt-10 flex cursor-grab snap-x snap-mandatory gap-6 overflow-x-auto pb-6 [scrollbar-width:none] active:cursor-grabbing"
          style={{ paddingInline: "max(1.5rem, calc((100vw - 72rem) / 2))", scrollPaddingInline: "max(1.5rem, calc((100vw - 72rem) / 2))" }}
          onPointerDown={(e) => {
            if (e.pointerType !== "mouse" || !track.current) return;
            drag.current = { x: e.clientX, left: track.current.scrollLeft };
            track.current.style.scrollSnapType = "none";
          }}
          onPointerMove={(e) => {
            if (drag.current && track.current) track.current.scrollLeft = drag.current.left - (e.clientX - drag.current.x);
          }}
          onPointerUp={() => {
            drag.current = null;
            if (track.current) track.current.style.scrollSnapType = "";
          }}
          onPointerLeave={() => {
            drag.current = null;
            if (track.current) track.current.style.scrollSnapType = "";
          }}
        >
          {SUITES.map((s) => (
            <article key={s.name} className="group w-[82vw] shrink-0 snap-start sm:w-[360px]">
              <div className="aspect-[4/5] overflow-hidden rounded-[1.5rem]">
                <div className="h-full transition-transform duration-700 group-hover:scale-105">
                  <SuiteArt palette={s.palette} />
                </div>
              </div>
              <div className="mt-5 flex items-baseline justify-between gap-3">
                <h3 className="text-3xl" style={{ fontFamily: SERIF }}>
                  {s.name}
                </h3>
                <p className="text-sm whitespace-nowrap opacity-70">
                  desde <b className="text-base opacity-100">${s.price.toLocaleString("es-MX")}</b> / noche
                </p>
              </div>
              <p className="mt-1 text-sm opacity-60">
                {s.size} · hasta {s.guests} huéspedes
              </p>
              <ul className="mt-3 flex flex-wrap gap-2 text-xs">
                {s.perks.map((p) => (
                  <li key={p} className="rounded-full px-3 py-1" style={{ background: C.sand }}>
                    {p}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      {/* Experiencias apiladas */}
      <section id="experiencias" className="px-6 pb-28" style={{ background: C.forest, color: C.ivory }}>
        <div className="mx-auto max-w-5xl pt-28">
          <p className="text-sm tracking-[0.4em] uppercase" style={{ color: C.gold }}>
            Experiencias
          </p>
          <h2 className="mt-3 text-5xl md:text-6xl" style={{ fontFamily: SERIF }}>
            Lo que no cabe en una foto
          </h2>
          <div className="mt-14 space-y-8">
            {EXPERIENCES.map((x, i) => (
              <article key={x.title} className="rs-exp sticky flex min-h-[46vh] flex-col justify-between rounded-[2rem] p-10 shadow-2xl md:flex-row md:items-end" style={{ top: `${96 + i * 24}px`, background: x.color }}>
                <span className="text-6xl">{x.icon}</span>
                <div className="max-w-md">
                  <p className="text-sm tracking-widest uppercase opacity-60">0{i + 1}</p>
                  <h3 className="mt-2 text-4xl" style={{ fontFamily: SERIF }}>
                    {x.title}
                  </h3>
                  <p className="mt-3 text-lg opacity-80">{x.text}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Galería */}
      <section id="galeria" className="mx-auto max-w-6xl px-6 py-28">
        <h2 className="text-5xl" style={{ fontFamily: SERIF }}>
          Galería
        </h2>
        <div className="rs-gallery mt-10 grid auto-rows-[180px] grid-cols-2 gap-4 md:grid-cols-4">
          {[
            ["#1f4d3a", "#c6a15b", "md:row-span-2"],
            ["#2d6d7d", "#9fd0cf", ""],
            ["#6b4a2b", "#e3c77d", ""],
            ["#3f7d5c", "#f5f0e6", "md:col-span-2"],
            ["#1d2447", "#c6a15b", ""],
            ["#7a3e2b", "#e9b77a", "md:row-span-2"],
            ["#24341f", "#e3c77d", ""],
          ].map(([a, b, span], i) => (
            <div key={i} className={`group overflow-hidden rounded-2xl ${span}`}>
              <div className="h-full w-full transition-transform duration-700 group-hover:scale-110" style={{ background: `radial-gradient(circle at ${30 + i * 9}% ${40 + (i % 3) * 15}%, ${b} 0%, ${a} 55%)` }} />
            </div>
          ))}
        </div>
      </section>

      <footer className="px-6 pt-20 pb-28" style={{ background: C.ink, color: C.ivory }}>
        <div className="mx-auto grid max-w-6xl gap-10 md:grid-cols-2">
          <div>
            <p className="text-4xl" style={{ fontFamily: SERIF }}>
              Selva Alta
            </p>
            <p className="mt-3 max-w-sm opacity-60">Resort boutique ficticio creado como demo de diseño editorial y animación con GSAP.</p>
          </div>
          <form onSubmit={(e) => e.preventDefault()} className="md:justify-self-end">
            <label htmlFor="rs-news" className="text-sm tracking-widest uppercase opacity-70">
              Recibe temporadas y tarifas
            </label>
            <div className="mt-3 flex overflow-hidden rounded-full border border-white/20">
              <input id="rs-news" type="email" placeholder="tu@correo.com" className="min-w-0 flex-1 bg-transparent px-5 py-3 outline-none placeholder:text-white/40" />
              <button type="submit" className="px-6 font-semibold text-white" style={{ background: C.gold }}>
                Suscribirme
              </button>
            </div>
          </form>
        </div>
      </footer>
    </div>
  );
}
