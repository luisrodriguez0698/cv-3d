"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { diffParts, downloadIcs, whatsappLink } from "@/lib/invite";

gsap.registerPlugin(useGSAP, ScrollTrigger);

/* Niño, familia y lugar ficticios creados para la demo. */
const EVENT = {
  name: "Mateo",
  age: 5,
  date: new Date("2027-02-13T16:00:00-06:00"),
  dateLabel: "Sábado 13 de febrero · 4:00 pm",
  venue: "Jardín de fiestas Dino Park",
  city: "Tuxtla Gutiérrez, Chiapas",
};

const BALLOON_COLORS = ["#ff5a5f", "#ffb020", "#22c38e", "#4f8cff", "#c86bff", "#ff7aa2", "#18c1d6", "#f97316", "#84cc16", "#e11d48"];
const CONFETTI = ["#ff5a5f", "#ffb020", "#22c38e", "#4f8cff", "#c86bff"];

const ACTIVITIES = [
  { icon: "🦕", title: "Excavación de fósiles", text: "Arenero con huesos escondidos y medallas de paleontólogo." },
  { icon: "🎨", title: "Pinta tu dino", text: "Mesa de manualidades con caretas y crayones." },
  { icon: "🪅", title: "Piñata T-Rex", text: "¡La más grande del jurásico!" },
  { icon: "🍰", title: "Pastel y dulces", text: "Pastel de volcán con lava de chocolate." },
];

function Dino({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 160" className={className} aria-hidden>
      <path d="M40 120 Q30 80 60 70 L120 60 Q150 40 165 55 Q180 70 160 80 L140 85 Q150 120 120 125 Z" fill="#22c38e" />
      <path d="M40 120 Q10 125 5 100 Q25 110 45 105 Z" fill="#22c38e" />
      {[70, 90, 110, 130].map((x, i) => (
        <path key={x} d={`M${x} ${66 - i * 2} l8 -14 l8 14 z`} fill="#ffb020" />
      ))}
      <circle cx="155" cy="64" r="4" fill="#14201a" />
      <path d="M150 76 q8 4 14 0" stroke="#14201a" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <rect x="62" y="118" width="14" height="26" rx="6" fill="#1aa577" />
      <rect x="104" y="118" width="14" height="26" rx="6" fill="#1aa577" />
      <circle cx="80" cy="95" r="6" fill="#1aa577" />
      <circle cx="105" cy="88" r="5" fill="#1aa577" />
    </svg>
  );
}

function Countdown() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  if (now === null) return null;
  const d = diffParts(EVENT.date, now);
  return (
    <p className="mt-4 inline-flex flex-wrap items-center justify-center gap-2 rounded-full bg-white px-5 py-2 font-display text-lg font-bold text-[#14201a] shadow-[0_6px_0_#0002]">
      ⏰ Faltan <span className="text-[#ff5a5f] tabular-nums">{d.days}</span> días, <span className="text-[#4f8cff] tabular-nums">{d.hours}</span> h y{" "}
      <span className="text-[#22c38e] tabular-nums">{d.minutes}</span> min
    </p>
  );
}

/** Minijuego: revienta los 10 globos para descubrir la sorpresa. */
function BalloonGame({ onWin }: { onWin: () => void }) {
  const area = useRef<HTMLDivElement>(null);
  const [popped, setPopped] = useState<Set<number>>(new Set());
  const total = BALLOON_COLORS.length;

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.utils.toArray<HTMLElement>(".balloon").forEach((b, i) => {
          gsap.to(b, { y: gsap.utils.random(-30, -12), x: gsap.utils.random(-10, 10), rotate: gsap.utils.random(-8, 8), duration: gsap.utils.random(1.6, 2.6), yoyo: true, repeat: -1, ease: "sine.inOut", delay: i * 0.1 });
        });
      });
    },
    { scope: area },
  );

  const pop = (i: number, e: React.MouseEvent<HTMLButtonElement>) => {
    if (popped.has(i)) return;
    const btn = e.currentTarget;
    const rect = btn.getBoundingClientRect();
    const host = area.current!.getBoundingClientRect();
    // Confeti desde el globo.
    for (let k = 0; k < 14; k++) {
      const c = document.createElement("span");
      c.style.cssText = `position:absolute;left:${rect.left - host.left + rect.width / 2}px;top:${rect.top - host.top + rect.height / 2}px;width:8px;height:12px;border-radius:2px;background:${CONFETTI[k % CONFETTI.length]};pointer-events:none`;
      area.current!.appendChild(c);
      gsap.to(c, { x: gsap.utils.random(-90, 90), y: gsap.utils.random(-90, 60), rotate: gsap.utils.random(-360, 360), autoAlpha: 0, duration: gsap.utils.random(0.7, 1.2), ease: "power2.out", onComplete: () => c.remove() });
    }
    gsap.to(btn, { scale: 1.5, autoAlpha: 0, duration: 0.18, ease: "power2.out" });
    const next = new Set(popped).add(i);
    setPopped(next);
    if (next.size === total) window.setTimeout(onWin, 350);
  };

  return (
    <div>
      <p className="font-display text-xl font-bold">
        🎈 Revienta los globos para descubrir la sorpresa ({popped.size}/{total})
      </p>
      <div className="mt-2 h-3 overflow-hidden rounded-full bg-white/60">
        <div className="h-full rounded-full bg-[#22c38e] transition-[width] duration-300" style={{ width: `${(popped.size / total) * 100}%` }} />
      </div>
      <div ref={area} className="relative mt-6 grid grid-cols-5 gap-3 sm:gap-5">
        {BALLOON_COLORS.map((c, i) => (
          <button key={c} type="button" onClick={(e) => pop(i, e)} disabled={popped.has(i)} aria-label={`Globo ${i + 1}`} className="balloon flex flex-col items-center disabled:pointer-events-none">
            <span className="block h-20 w-16 rounded-[50%_50%_48%_48%/55%_55%_45%_45%] shadow-[inset_-8px_-10px_0_#0002]" style={{ background: c }}>
              <span className="mt-3 ml-3 block h-5 w-3 rounded-full bg-white/50" />
            </span>
            <span className="h-8 w-px bg-[#14201a]/40" />
          </button>
        ))}
      </div>
    </div>
  );
}

function Rsvp() {
  const [form, setForm] = useState({ parent: "", kids: 1, adults: 1, allergies: "" });
  const [error, setError] = useState("");
  const msg = `¡Hola! Confirmamos asistencia al cumple de ${EVENT.name} 🦖. Somos ${form.kids} niño${form.kids > 1 ? "s" : ""} y ${form.adults} adulto${form.adults > 1 ? "s" : ""}. ${form.allergies ? `Alergias: ${form.allergies}. ` : ""}— ${form.parent.trim() || "___"}`;
  const stepper = (key: "kids" | "adults", label: string) => (
    <div className="flex items-center justify-between rounded-2xl bg-white px-4 py-3">
      <span className="font-semibold">{label}</span>
      <div className="flex items-center gap-3">
        <button type="button" aria-label={`Menos ${label.toLowerCase()}`} onClick={() => setForm({ ...form, [key]: Math.max(key === "kids" ? 1 : 0, form[key] - 1) })} className="grid size-9 place-items-center rounded-full bg-[#ffe7b0] text-lg font-bold">
          −
        </button>
        <span className="w-5 text-center font-display text-xl font-bold tabular-nums">{form[key]}</span>
        <button type="button" aria-label={`Más ${label.toLowerCase()}`} onClick={() => setForm({ ...form, [key]: Math.min(6, form[key] + 1) })} className="grid size-9 place-items-center rounded-full bg-[#b9f2d6] text-lg font-bold">
          +
        </button>
      </div>
    </div>
  );
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (form.parent.trim().length < 3) return setError("Escribe el nombre de mamá, papá o tutor.");
        setError("");
        window.open(whatsappLink(msg), "_blank", "noopener");
      }}
      className="mx-auto max-w-md space-y-3 rounded-[2rem] bg-[#fff3d6] p-6 shadow-[0_10px_0_#0001]"
    >
      <label className="block">
        <span className="font-semibold">Nombre de mamá / papá</span>
        <input value={form.parent} onChange={(e) => setForm({ ...form, parent: e.target.value })} aria-invalid={!!error} className="mt-1 w-full rounded-2xl border-2 border-transparent bg-white px-4 py-3 outline-none focus:border-[#4f8cff]" />
      </label>
      {error && <p className="text-sm font-semibold text-[#e11d48]">{error}</p>}
      {stepper("kids", "Niños")}
      {stepper("adults", "Adultos")}
      <label className="block">
        <span className="font-semibold">¿Alguna alergia?</span>
        <input value={form.allergies} onChange={(e) => setForm({ ...form, allergies: e.target.value })} placeholder="Opcional" className="mt-1 w-full rounded-2xl border-2 border-transparent bg-white px-4 py-3 outline-none focus:border-[#4f8cff]" />
      </label>
      <button type="submit" className="w-full rounded-full bg-[#25d366] py-3.5 font-display text-lg font-bold text-white shadow-[0_6px_0_#1a9e4c] active:translate-y-1 active:shadow-[0_2px_0_#1a9e4c]">
        Confirmar por WhatsApp
      </button>
    </form>
  );
}

export default function KidsInvite() {
  const root = useRef<HTMLDivElement>(null);
  const [won, setWon] = useState(false);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from(".kid-title span", { y: 80, rotate: () => gsap.utils.random(-25, 25), autoAlpha: 0, stagger: 0.06, duration: 0.8, ease: "back.out(2.2)" });
        gsap.from(".kid-age", { scale: 0, rotate: -180, duration: 1, ease: "elastic.out(1, 0.5)", delay: 0.6 });
        gsap.to(".kid-dino", { y: -14, duration: 0.45, ease: "power1.inOut", yoyo: true, repeat: -1 });
        gsap.to(".kid-cloud", { x: 40, duration: 6, ease: "sine.inOut", yoyo: true, repeat: -1, stagger: 1 });
        gsap.utils.toArray<HTMLElement>(".kid-reveal").forEach((el) => {
          gsap.from(el, { y: 60, scale: 0.92, autoAlpha: 0, duration: 0.8, ease: "back.out(1.6)", scrollTrigger: { trigger: el, start: "top 85%" } });
        });
      });
    },
    { scope: root },
  );

  // Al ganar: lluvia de confeti y la sorpresa aparece.
  useEffect(() => {
    if (!won || !root.current) return;
    const host = root.current;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      for (let k = 0; k < 90; k++) {
        const c = document.createElement("span");
        c.style.cssText = `position:fixed;left:${Math.random() * 100}vw;top:-20px;width:9px;height:14px;border-radius:2px;background:${CONFETTI[k % CONFETTI.length]};pointer-events:none;z-index:60`;
        host.appendChild(c);
        gsap.to(c, { y: window.innerHeight + 40, x: gsap.utils.random(-120, 120), rotate: gsap.utils.random(-720, 720), duration: gsap.utils.random(2, 3.5), ease: "power1.in", delay: Math.random() * 0.6, onComplete: () => c.remove() });
      }
    }
    gsap.fromTo(".kid-surprise", { scale: 0.5, rotate: -6, autoAlpha: 0 }, { scale: 1, rotate: 0, autoAlpha: 1, duration: 0.8, ease: "back.out(2)" });
  }, [won]);

  return (
    <div ref={root} className="relative min-h-dvh overflow-x-hidden font-display text-[#14201a]" style={{ background: "linear-gradient(180deg, #8fd3ff 0%, #c9ecff 45%, #fff6d8 100%)" }}>
      {/* Nubes */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-80">
        {[
          [8, 12, 1.2],
          [62, 6, 0.9],
          [80, 28, 1],
        ].map(([l, t, s], i) => (
          <span key={i} className="kid-cloud absolute text-7xl opacity-90" style={{ left: `${l}%`, top: `${t}%`, transform: `scale(${s})` }}>
            ☁️
          </span>
        ))}
      </div>

      {/* Portada */}
      <section className="relative mx-auto flex min-h-dvh max-w-4xl flex-col items-center justify-center px-6 py-20 text-center">
        <p className="rounded-full bg-white/80 px-4 py-1 font-sans text-sm font-bold tracking-widest uppercase">¡Estás invitado!</p>
        <h1 className="kid-title mt-6 text-[clamp(3.2rem,12vw,7rem)] leading-none font-bold">
          {[..."¡Mateo"].map((ch, i) => (
            <span key={i} className="inline-block" style={{ color: CONFETTI[i % CONFETTI.length], textShadow: "0 6px 0 #0002" }}>
              {ch}
            </span>
          ))}
          <br />
          {[..."cumple!"].map((ch, i) => (
            <span key={i} className="inline-block" style={{ color: CONFETTI[(i + 2) % CONFETTI.length], textShadow: "0 6px 0 #0002" }}>
              {ch}
            </span>
          ))}
        </h1>
        <div className="kid-age mt-6 grid size-32 place-items-center rounded-full bg-[#ffb020] text-7xl font-bold text-white shadow-[0_10px_0_#d48a00]">{EVENT.age}</div>
        <Dino className="kid-dino mt-6 w-56" />
        <p className="mt-4 text-2xl font-bold">{EVENT.dateLabel}</p>
        <p className="font-sans text-lg">
          {EVENT.venue} · {EVENT.city}
        </p>
        <Countdown />
      </section>

      {/* Minijuego */}
      <section className="kid-reveal mx-auto max-w-2xl px-6 py-12 text-center">
        <div className="rounded-[2rem] bg-white/70 p-6 shadow-[0_10px_0_#0001] backdrop-blur">
          {won ? (
            <div className="kid-surprise py-4">
              <p className="text-6xl">🦖🎉</p>
              <h2 className="mt-3 text-3xl font-bold">¡Sorpresa! Fiesta jurásica</h2>
              <p className="mt-2 font-sans text-lg">Ven disfrazado de tu dinosaurio favorito: ¡habrá premio al mejor disfraz! 🏆</p>
            </div>
          ) : (
            <BalloonGame onWin={() => setWon(true)} />
          )}
        </div>
      </section>

      {/* Actividades */}
      <section className="mx-auto max-w-4xl px-6 py-12">
        <h2 className="kid-reveal text-center text-4xl font-bold">¿Qué haremos?</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {ACTIVITIES.map((a, i) => (
            <article key={a.title} className="kid-reveal flex items-center gap-4 rounded-[1.75rem] bg-white p-5 shadow-[0_8px_0_#0001]" style={{ borderLeft: `10px solid ${CONFETTI[i % CONFETTI.length]}` }}>
              <span className="text-5xl">{a.icon}</span>
              <div>
                <h3 className="text-xl font-bold">{a.title}</h3>
                <p className="font-sans text-[#14201a]/70">{a.text}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Cuándo y dónde */}
      <section className="kid-reveal mx-auto max-w-2xl px-6 py-12 text-center">
        <div className="rounded-[2rem] bg-[#4f8cff] p-8 text-white shadow-[0_10px_0_#2f63c4]">
          <p className="text-5xl">📍</p>
          <h2 className="mt-2 text-3xl font-bold">{EVENT.venue}</h2>
          <p className="font-sans">{EVENT.city}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => downloadIcs({ title: `Cumpleaños de ${EVENT.name} 🦖`, start: EVENT.date, hours: 4, location: `${EVENT.venue}, ${EVENT.city}`, description: "Fiesta jurásica: ¡ven disfrazado de dinosaurio!", file: "cumple-mateo" })}
              className="rounded-full bg-white px-6 py-3 font-bold text-[#2f63c4] shadow-[0_5px_0_#0002]"
            >
              📅 Agregar al calendario
            </button>
            <a href="https://www.google.com/maps/search/Tuxtla+Guti%C3%A9rrez+Chiapas" target="_blank" rel="noopener" className="rounded-full bg-[#ffb020] px-6 py-3 font-bold shadow-[0_5px_0_#0002]">
              🗺️ Cómo llegar
            </a>
          </div>
        </div>
      </section>

      {/* Confirmación */}
      <section className="px-6 py-12">
        <h2 className="kid-reveal mb-6 text-center text-4xl font-bold">¿Vienes a la fiesta?</h2>
        <div className="kid-reveal">
          <Rsvp />
        </div>
      </section>

      <footer className="px-6 pt-6 pb-28 text-center font-sans text-xs text-[#14201a]/50">Niño, familia y lugar ficticios · demo de invitación con React y GSAP</footer>
    </div>
  );
}
