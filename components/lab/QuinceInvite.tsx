"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { diffParts, downloadIcs, whatsappLink } from "@/lib/invite";

gsap.registerPlugin(useGSAP, ScrollTrigger);

/* Quinceañera, familia y lugares ficticios creados para la demo. */
const EVENT = {
  name: "Valentina",
  date: new Date("2027-03-20T18:00:00-06:00"),
  dateLabel: "Sábado 20 de marzo de 2027",
  church: "Parroquia de San Marcos · 18:00",
  venue: "Salón Cristal Imperial · 20:30",
  city: "Tuxtla Gutiérrez, Chiapas",
};
const P = { plum: "#1f0f24", wine: "#3b1736", rose: "#e8a3b8", gold: "#d4af37", champagne: "#f3e3c3" };
const SERIF = "'Cormorant Garamond', 'Playfair Display', Georgia, serif";
const GOLD_TEXT = "bg-[linear-gradient(100deg,#b8860b_0%,#f9e29c_25%,#d4af37_50%,#fff3c4_70%,#b8860b_100%)] bg-[length:200%_auto] bg-clip-text text-transparent";

const FAMILY = [
  { role: "Mis papás", names: ["Laura Méndez", "Roberto Cruz"] },
  { role: "Padrinos de velación", names: ["Ana y Jorge Pineda"] },
  { role: "Padrinos de anillo", names: ["Sofía y Luis Herrera"] },
  { role: "Padrinos de pastel", names: ["Marta y Raúl Ortiz"] },
];

const PLAN = [
  { time: "18:00", title: "Misa de acción de gracias", place: "Parroquia de San Marcos", icon: "⛪" },
  { time: "20:30", title: "Recepción", place: "Salón Cristal Imperial", icon: "🥂" },
  { time: "21:30", title: "Vals y brindis", place: "Pista central", icon: "💃" },
  { time: "22:30", title: "¡Fiesta!", place: "DJ y mesa de postres", icon: "🎉" },
];

const PHOTOS = [
  { caption: "Mi primer año", from: "#f8d7e3", to: "#e8a3b8", icon: "👶" },
  { caption: "Primera comunión", from: "#f3e3c3", to: "#d4af37", icon: "🕊️" },
  { caption: "Ballet, 10 años", from: "#e9d5ff", to: "#a78bfa", icon: "🩰" },
  { caption: "Con mis amigas", from: "#fde68a", to: "#f59e0b", icon: "💛" },
  { caption: "Sesión XV", from: "#fbcfe8", to: "#be185d", icon: "👑" },
];

/** Caja de música: vals en 3/4 sintetizado con Web Audio (sin archivos). */
function useMusicBox() {
  const ctxRef = useRef<AudioContext | null>(null);
  const timer = useRef<number | null>(null);
  const [playing, setPlaying] = useState(false);

  const stop = () => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    ctxRef.current?.close().catch(() => undefined);
    ctxRef.current = null;
    setPlaying(false);
  };

  const start = () => {
    const ctx = new AudioContext();
    ctxRef.current = ctx;
    const master = ctx.createGain();
    master.gain.value = 0.18;
    master.connect(ctx.destination);
    // Melodía original en Do mayor, compás de 3/4.
    const melody = [76, 79, 84, 83, 79, 76, 77, 81, 86, 84, 81, 77, 76, 79, 84, 88, 86, 84, 83, 79, 81, 83, 84, 0];
    const bass = [48, 55, 55, 53, 60, 60, 48, 55, 55, 55, 59, 59];
    const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);
    const beat = 0.32;
    let step = 0;
    const play = (freq: number, t: number, vol: number, dur: number) => {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = freq;
      const o2 = ctx.createOscillator();
      o2.type = "sine";
      o2.frequency.value = freq * 3; // brillo metálico de caja de música
      const g = ctx.createGain();
      const g2 = ctx.createGain();
      g2.gain.value = 0.12;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      o2.connect(g2).connect(g);
      g.connect(master);
      o.start(t);
      o2.start(t);
      o.stop(t + dur);
      o2.stop(t + dur);
    };
    const tick = () => {
      const t = ctx.currentTime + 0.05;
      const n = melody[step % melody.length]!;
      if (n) play(midi(n), t, 0.5, 1.1);
      if (step % 3 === 0) play(midi(bass[Math.floor(step / 3) % bass.length]!), t, 0.35, 1.4);
      else play(midi(bass[Math.floor(step / 3) % bass.length]! + (step % 3 === 1 ? 16 : 19)), t, 0.15, 0.5);
      step++;
    };
    tick();
    timer.current = window.setInterval(tick, beat * 1000);
    setPlaying(true);
  };

  useEffect(() => stop, []);
  return { playing, toggle: () => (playing ? stop() : start()) };
}

function Countdown() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  if (now === null) return <div className="h-24" />;
  const d = diffParts(EVENT.date, now);
  return (
    <div className="flex justify-center gap-3 sm:gap-5" aria-label="Cuenta regresiva">
      {[
        [d.days, "días"],
        [d.hours, "horas"],
        [d.minutes, "min"],
        [d.seconds, "seg"],
      ].map(([v, l]) => (
        <div key={l as string} className="flex w-[4.5rem] flex-col items-center rounded-2xl border border-[#d4af37]/40 bg-white/5 py-3 backdrop-blur sm:w-24">
          <span className={`text-4xl tabular-nums sm:text-5xl ${GOLD_TEXT}`} style={{ fontFamily: SERIF }}>
            {String(v).padStart(2, "0")}
          </span>
          <span className="text-[10px] tracking-[0.25em] text-white/60 uppercase">{l}</span>
        </div>
      ))}
    </div>
  );
}

function Rsvp() {
  const [name, setName] = useState("");
  const [guests, setGuests] = useState(2);
  const [error, setError] = useState("");
  const message = `¡Hola! Soy ${name.trim() || "___"} y confirmo mi asistencia a los XV años de ${EVENT.name} el ${EVENT.dateLabel}. Asistiremos ${guests} persona${guests > 1 ? "s" : ""}. 💖`;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim().length < 3) {
          setError("Escribe tu nombre para confirmar.");
          return;
        }
        setError("");
        window.open(whatsappLink(message), "_blank", "noopener");
      }}
      className="mx-auto max-w-md space-y-4 rounded-[2rem] border border-[#d4af37]/30 bg-white/5 p-7 backdrop-blur"
      noValidate
    >
      <div>
        <label htmlFor="xv-name" className="text-sm text-white/80">
          Tu nombre
        </label>
        <input id="xv-name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!error} className="mt-1 w-full rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-white outline-none placeholder:text-white/40 focus:border-[#d4af37]" placeholder="Nombre y apellido" />
        {error && <p className="mt-1 text-sm text-[#e8a3b8]">{error}</p>}
      </div>
      <div>
        <span className="text-sm text-white/80">¿Cuántos asistirán?</span>
        <div className="mt-2 flex gap-2">
          {[1, 2, 3, 4].map((n) => (
            <button key={n} type="button" onClick={() => setGuests(n)} aria-pressed={guests === n} className={`flex-1 rounded-xl py-2.5 font-semibold transition ${guests === n ? "bg-[#d4af37] text-[#1f0f24]" : "border border-white/15 text-white/80"}`}>
              {n}
            </button>
          ))}
        </div>
      </div>
      <p className="rounded-xl bg-black/20 p-3 text-xs text-white/60">
        <span className="text-white/80">Vista previa del mensaje:</span> {message}
      </p>
      <button type="submit" className="flex w-full items-center justify-center gap-2 rounded-full bg-[#25d366] py-3.5 font-semibold text-white shadow-lg transition hover:brightness-105">
        Confirmar por WhatsApp
      </button>
    </form>
  );
}

export default function QuinceInvite() {
  const root = useRef<HTMLDivElement>(null);
  const [opened, setOpened] = useState(false);
  const [photo, setPhoto] = useState(0);
  const music = useMusicBox();

  // Destellos dorados flotando (siempre de fondo).
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.utils.toArray<HTMLElement>(".xv-spark").forEach((s) => {
          const loop = () =>
            gsap.fromTo(
              s,
              { x: gsap.utils.random(0, window.innerWidth), y: gsap.utils.random(0, window.innerHeight), scale: 0, opacity: 0 },
              { scale: gsap.utils.random(0.4, 1.2), opacity: 1, duration: gsap.utils.random(0.8, 1.6), yoyo: true, repeat: 1, ease: "sine.inOut", delay: gsap.utils.random(0, 3), onComplete: loop },
            );
          loop();
        });
        gsap.to(".xv-shimmer", { backgroundPosition: "200% center", duration: 4, ease: "none", repeat: -1 });
      });
    },
    { scope: root },
  );

  const open = () => {
    if (!music.playing) music.toggle();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setOpened(true);
      return;
    }
    gsap
      .timeline({ onComplete: () => setOpened(true) })
      .to(".xv-open-btn", { scale: 0, autoAlpha: 0, duration: 0.3 })
      .to(".xv-curtain-l", { xPercent: -100, duration: 1.4, ease: "power3.inOut" }, "<0.1")
      .to(".xv-curtain-r", { xPercent: 100, duration: 1.4, ease: "power3.inOut" }, "<");
  };

  useGSAP(
    () => {
      if (!opened) return;
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from(".xv-hero > *", { y: 40, autoAlpha: 0, stagger: 0.15, duration: 1.1, ease: "power3.out" });
        gsap.utils.toArray<HTMLElement>(".xv-reveal").forEach((el) => {
          gsap.from(el, { y: 50, autoAlpha: 0, duration: 1, ease: "power3.out", scrollTrigger: { trigger: el, start: "top 85%" } });
        });
      });
    },
    { scope: root, dependencies: [opened] },
  );

  const go = (dir: 1 | -1) => {
    setPhoto((p) => (p + dir + PHOTOS.length) % PHOTOS.length);
    gsap.fromTo(".xv-photo", { x: dir * 40, autoAlpha: 0, rotate: dir * 3 }, { x: 0, autoAlpha: 1, rotate: 0, duration: 0.5, ease: "power3.out" });
  };

  const current = PHOTOS[photo]!;

  return (
    <div ref={root} className="relative min-h-dvh overflow-x-hidden text-white" style={{ background: `radial-gradient(ellipse at top, ${P.wine}, ${P.plum} 60%)` }}>
      <div aria-hidden className="pointer-events-none fixed inset-0 z-30">
        {Array.from({ length: 22 }, (_, i) => (
          <span key={i} className="xv-spark absolute top-0 left-0 text-[#f9e29c]" style={{ fontSize: 8 + (i % 4) * 4 }}>
            ✦
          </span>
        ))}
      </div>

      {/* Telón */}
      {!opened && (
        <div className="fixed inset-0 z-50 flex">
          <div className="xv-curtain-l h-full w-1/2 shadow-2xl" style={{ background: `repeating-linear-gradient(90deg, #5a1330 0 28px, #6d1a3b 28px 56px)` }} />
          <div className="xv-curtain-r h-full w-1/2 shadow-2xl" style={{ background: `repeating-linear-gradient(90deg, #6d1a3b 0 28px, #5a1330 28px 56px)` }} />
          <div className="xv-open-btn absolute inset-0 grid place-items-center">
            <div className="text-center">
              <p className="text-sm tracking-[0.4em] text-[#f3e3c3]/80 uppercase">Mis XV años</p>
              <p className={`xv-shimmer mt-2 text-7xl italic ${GOLD_TEXT}`} style={{ fontFamily: SERIF }}>
                {EVENT.name}
              </p>
              <button type="button" onClick={open} className="mt-8 rounded-full border border-[#d4af37] bg-[#1f0f24]/60 px-8 py-3 tracking-widest text-[#f3e3c3] uppercase backdrop-blur transition hover:bg-[#d4af37] hover:text-[#1f0f24]">
                Abrir invitación ♪
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Botón de música */}
      <button type="button" onClick={music.toggle} aria-pressed={music.playing} aria-label={music.playing ? "Pausar música" : "Reproducir música"} className="fixed top-4 right-4 z-40 grid size-12 place-items-center rounded-full border border-[#d4af37]/60 bg-[#1f0f24]/70 text-xl backdrop-blur">
        <span className={music.playing ? "animate-spin [animation-duration:3s]" : ""}>{music.playing ? "💿" : "🎵"}</span>
      </button>

      {/* Portada */}
      <section className="xv-hero flex min-h-dvh flex-col items-center justify-center px-6 text-center">
        <p className="text-4xl">👑</p>
        <p className="mt-4 text-sm tracking-[0.45em] text-[#f3e3c3]/80 uppercase">Te invito a celebrar mis</p>
        <p className={`xv-shimmer text-[clamp(5rem,20vw,11rem)] leading-none ${GOLD_TEXT}`} style={{ fontFamily: SERIF }}>
          XV
        </p>
        <h1 className="-mt-2 text-[clamp(3rem,10vw,6rem)] italic" style={{ fontFamily: SERIF }}>
          {EVENT.name}
        </h1>
        <p className="mt-4 tracking-wide text-[#f3e3c3]">{EVENT.dateLabel}</p>
        <div className="mt-10">
          <Countdown />
        </div>
      </section>

      {/* Mensaje */}
      <section className="xv-reveal mx-auto max-w-2xl px-6 py-16 text-center">
        <p className="text-3xl leading-snug italic text-[#f3e3c3]" style={{ fontFamily: SERIF }}>
          “Hoy cierro un capítulo lleno de sueños y abro otro con ilusión. Gracias a Dios y a mis papás por cada paso. Quiero que estés conmigo en esta noche tan especial.”
        </p>
      </section>

      {/* Familia */}
      <section className="xv-reveal mx-auto grid max-w-4xl gap-4 px-6 py-12 sm:grid-cols-2">
        {FAMILY.map((f) => (
          <div key={f.role} className="rounded-2xl border border-[#d4af37]/25 bg-white/5 p-6 text-center">
            <p className="text-xs tracking-[0.3em] text-[#d4af37] uppercase">{f.role}</p>
            {f.names.map((n) => (
              <p key={n} className="mt-2 text-2xl" style={{ fontFamily: SERIF }}>
                {n}
              </p>
            ))}
          </div>
        ))}
      </section>

      {/* Itinerario */}
      <section className="mx-auto max-w-3xl px-6 py-16">
        <h2 className={`xv-reveal text-center text-5xl ${GOLD_TEXT}`} style={{ fontFamily: SERIF }}>
          Programa
        </h2>
        <ol className="mt-10 grid gap-4 sm:grid-cols-2">
          {PLAN.map((p) => (
            <li key={p.time} className="xv-reveal flex items-center gap-4 rounded-2xl bg-white/5 p-5 ring-1 ring-white/10">
              <span className="text-3xl">{p.icon}</span>
              <div>
                <p className="text-sm font-semibold text-[#d4af37]">{p.time}</p>
                <p className="text-xl" style={{ fontFamily: SERIF }}>
                  {p.title}
                </p>
                <p className="text-sm text-white/60">{p.place}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="xv-reveal mt-8 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => downloadIcs({ title: `XV años de ${EVENT.name}`, start: EVENT.date, hours: 7, location: `${EVENT.venue}, ${EVENT.city}`, description: `${EVENT.church}\n${EVENT.venue}`, file: "xv-valentina" })}
            className="rounded-full bg-[#d4af37] px-6 py-3 font-semibold text-[#1f0f24]"
          >
            📅 Agregar al calendario
          </button>
          <a href="https://www.google.com/maps/search/Tuxtla+Guti%C3%A9rrez+Chiapas" target="_blank" rel="noopener" className="rounded-full border border-white/25 px-6 py-3 font-semibold">
            📍 Cómo llegar
          </a>
        </div>
      </section>

      {/* Galería */}
      <section className="xv-reveal mx-auto max-w-md px-6 py-16 text-center">
        <h2 className={`text-5xl ${GOLD_TEXT}`} style={{ fontFamily: SERIF }}>
          Mis recuerdos
        </h2>
        <div className="relative mt-10">
          <figure className="xv-photo mx-auto w-72 rotate-1 rounded-sm bg-[#fdf8ef] p-3 pb-10 text-[#3b1736] shadow-2xl">
            <div className="grid aspect-square place-items-center text-7xl" style={{ background: `linear-gradient(135deg, ${current.from}, ${current.to})` }}>
              {current.icon}
            </div>
            <figcaption className="mt-3 text-xl italic" style={{ fontFamily: SERIF }}>
              {current.caption}
            </figcaption>
          </figure>
          <div className="mt-6 flex items-center justify-center gap-4">
            <button type="button" onClick={() => go(-1)} aria-label="Foto anterior" className="grid size-11 place-items-center rounded-full border border-white/25">
              ←
            </button>
            <span className="text-sm text-white/60 tabular-nums">
              {photo + 1} / {PHOTOS.length}
            </span>
            <button type="button" onClick={() => go(1)} aria-label="Foto siguiente" className="grid size-11 place-items-center rounded-full border border-white/25">
              →
            </button>
          </div>
        </div>
      </section>

      {/* Vestimenta y regalos */}
      <section className="mx-auto grid max-w-4xl gap-4 px-6 py-12 md:grid-cols-2">
        <div className="xv-reveal rounded-2xl border border-white/10 bg-white/5 p-7">
          <p className="text-3xl">👗</p>
          <h3 className="mt-3 text-3xl" style={{ fontFamily: SERIF }}>
            Código de vestimenta
          </h3>
          <p className="mt-2 text-white/70">Etiqueta rigurosa. El color rosa palo está reservado para la quinceañera.</p>
          <div className="mt-4 flex gap-2" aria-label="Colores sugeridos">
            {["#1f2937", "#7f1d1d", "#14532d", "#1e3a8a", "#d4af37"].map((c) => (
              <span key={c} className="size-9 rounded-full ring-2 ring-white/30" style={{ background: c }} />
            ))}
          </div>
        </div>
        <div className="xv-reveal rounded-2xl border border-white/10 bg-white/5 p-7">
          <p className="text-3xl">💌</p>
          <h3 className="mt-3 text-3xl" style={{ fontFamily: SERIF }}>
            Lluvia de sobres
          </h3>
          <p className="mt-2 text-white/70">Tu presencia es mi mejor regalo. Si deseas tener un detalle, habrá un buzón de sobres en la recepción.</p>
        </div>
      </section>

      {/* Confirmación */}
      <section className="px-6 py-16">
        <h2 className={`xv-reveal mb-8 text-center text-5xl ${GOLD_TEXT}`} style={{ fontFamily: SERIF }}>
          Confirma tu asistencia
        </h2>
        <div className="xv-reveal">
          <Rsvp />
        </div>
      </section>

      <footer className="px-6 pt-8 pb-28 text-center text-xs text-white/40">Quinceañera, familia y lugares ficticios · demo de invitación con React, Web Audio y GSAP</footer>
    </div>
  );
}
