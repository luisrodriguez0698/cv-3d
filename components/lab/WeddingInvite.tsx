"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP, ScrollTrigger);

/* Pareja y lugar ficticios, creados para la demo. */
const EVENT = {
  names: ["Ana", "Diego"],
  date: new Date("2027-05-15T17:00:00-06:00"),
  dateLabel: "Sábado 15 de mayo de 2027",
  venue: "Jardín Las Bugambilias",
  city: "San Cristóbal de las Casas, Chiapas",
};

const P = { ivory: "#fbf6f0", blush: "#f3d6d6", rose: "#c86b8a", sage: "#8aa68f", ink: "#3d2a33", gold: "#c9a45c" };
const SERIF = "'Cormorant Garamond', 'Playfair Display', Georgia, 'Times New Roman', serif";

const SCHEDULE = [
  { time: "17:00", title: "Ceremonia", text: "Bajo el árbol de jacaranda del jardín.", icon: "💍" },
  { time: "18:30", title: "Cóctel", text: "Mezcal, aguas frescas y marimba en vivo.", icon: "🥂" },
  { time: "20:00", title: "Cena", text: "Menú de temporada con sabores chiapanecos.", icon: "🍽️" },
  { time: "22:00", title: "Fiesta", text: "¡A bailar hasta que el cuerpo aguante!", icon: "💃" },
];

function useCountdown(target: Date) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const diff = Math.max(0, target.getTime() - (now ?? target.getTime()));
  return {
    ready: now !== null,
    days: Math.floor(diff / 86_400_000),
    hours: Math.floor(diff / 3_600_000) % 24,
    minutes: Math.floor(diff / 60_000) % 60,
    seconds: Math.floor(diff / 1000) % 60,
  };
}

function CountUnit({ value, label }: { value: number; label: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(value);
  useEffect(() => {
    if (prev.current !== value && ref.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.fromTo(ref.current, { yPercent: -60, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: 0.45, ease: "back.out(2)" });
    }
    prev.current = value;
  }, [value]);
  return (
    <div className="flex w-20 flex-col items-center rounded-2xl bg-white/70 py-4 shadow-sm ring-1 ring-black/5 sm:w-24">
      <span ref={ref} className="text-4xl tabular-nums sm:text-5xl" style={{ fontFamily: SERIF }}>
        {String(value).padStart(2, "0")}
      </span>
      <span className="mt-1 text-[11px] font-semibold tracking-[0.2em] uppercase opacity-60">{label}</span>
    </div>
  );
}

interface Rsvp {
  name: string;
  attending: "si" | "no" | "";
  guests: number;
  message: string;
}

function RsvpForm() {
  const [form, setForm] = useState<Rsvp>({ name: "", attending: "", guests: 1, message: "" });
  const [errors, setErrors] = useState<Partial<Record<keyof Rsvp, string>>>({});
  const [sent, setSent] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (form.name.trim().length < 3) next.name = "Escribe tu nombre completo.";
    if (!form.attending) next.attending = "Cuéntanos si podrás acompañarnos.";
    setErrors(next);
    if (Object.keys(next).length) {
      gsap.fromTo(box.current, { x: -8 }, { x: 0, duration: 0.5, ease: "elastic.out(1, 0.3)" });
      return;
    }
    setSent(true);
    // Confeti de corazones.
    const host = box.current;
    if (!host || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (let i = 0; i < 26; i++) {
      const h = document.createElement("span");
      h.textContent = ["💗", "🤍", "✨"][i % 3]!;
      h.style.cssText = "position:absolute;left:50%;top:40%;font-size:22px;pointer-events:none";
      host.appendChild(h);
      gsap.to(h, { x: gsap.utils.random(-220, 220), y: gsap.utils.random(-260, 60), rotate: gsap.utils.random(-90, 90), autoAlpha: 0, duration: gsap.utils.random(1.2, 2), ease: "power2.out", onComplete: () => h.remove() });
    }
  };

  const field = "mt-1 w-full rounded-xl border-0 bg-white px-4 py-3 shadow-sm ring-1 ring-black/10 outline-none focus:ring-2";

  return (
    <div ref={box} className="relative mx-auto max-w-lg rounded-[2rem] bg-white/60 p-8 shadow-xl ring-1 ring-black/5 backdrop-blur">
      {sent ? (
        <div className="py-10 text-center" role="status">
          <p className="text-5xl">💌</p>
          <h3 className="mt-4 text-4xl" style={{ fontFamily: SERIF }}>
            ¡Gracias, {form.name.split(" ")[0]}!
          </h3>
          <p className="mt-3 opacity-75">{form.attending === "si" ? `Te esperamos${form.guests > 1 ? ` junto a ${form.guests - 1} acompañante${form.guests > 2 ? "s" : ""}` : ""}. 🥂` : "Te extrañaremos, gracias por avisarnos."}</p>
          <p className="mt-6 text-xs opacity-50">Demo: la respuesta no se envía a ningún servidor.</p>
          <button type="button" onClick={() => setSent(false)} className="mt-6 text-sm font-semibold underline" style={{ color: P.rose }}>
            Editar respuesta
          </button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-5">
          <div>
            <label htmlFor="rsvp-name" className="text-sm font-semibold">
              Nombre completo
            </label>
            <input id="rsvp-name" className={field} style={{ ["--tw-ring-color" as string]: P.rose }} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-invalid={!!errors.name} aria-describedby={errors.name ? "err-name" : undefined} autoComplete="name" />
            {errors.name && (
              <p id="err-name" className="mt-1 text-sm" style={{ color: P.rose }}>
                {errors.name}
              </p>
            )}
          </div>
          <fieldset>
            <legend className="text-sm font-semibold">¿Nos acompañas?</legend>
            <div className="mt-2 grid grid-cols-2 gap-3">
              {(["si", "no"] as const).map((v) => (
                <label key={v} className="cursor-pointer rounded-xl px-4 py-3 text-center font-semibold shadow-sm ring-1 ring-black/10 transition has-checked:text-white" style={form.attending === v ? { background: P.rose } : { background: "#fff" }}>
                  <input type="radio" name="attending" value={v} className="sr-only" checked={form.attending === v} onChange={() => setForm({ ...form, attending: v })} />
                  {v === "si" ? "¡Ahí estaré! 🎉" : "No podré 😢"}
                </label>
              ))}
            </div>
            {errors.attending && (
              <p className="mt-1 text-sm" style={{ color: P.rose }}>
                {errors.attending}
              </p>
            )}
          </fieldset>
          {form.attending === "si" && (
            <div>
              <label htmlFor="rsvp-guests" className="text-sm font-semibold">
                Número de personas (incluyéndote)
              </label>
              <select id="rsvp-guests" className={field} value={form.guests} onChange={(e) => setForm({ ...form, guests: Number(e.target.value) })}>
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label htmlFor="rsvp-msg" className="text-sm font-semibold">
              Mensaje para los novios <span className="font-normal opacity-60">(opcional)</span>
            </label>
            <textarea id="rsvp-msg" rows={3} className={field} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
          </div>
          <button type="submit" className="w-full rounded-full py-4 font-semibold tracking-wide text-white shadow-lg transition active:scale-[0.98]" style={{ background: P.ink }}>
            Confirmar asistencia
          </button>
        </form>
      )}
    </div>
  );
}

export default function WeddingInvite() {
  const root = useRef<HTMLDivElement>(null);
  const [opened, setOpened] = useState(false);
  const count = useCountdown(EVENT.date);

  // Pétalos cayendo en bucle.
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.utils.toArray<HTMLElement>(".petal").forEach((p) => {
          const fall = () =>
            gsap.fromTo(
              p,
              { x: gsap.utils.random(0, window.innerWidth), y: -40, rotate: gsap.utils.random(0, 360) },
              { y: window.innerHeight + 40, x: `+=${gsap.utils.random(-160, 160)}`, rotate: `+=${gsap.utils.random(180, 540)}`, duration: gsap.utils.random(7, 14), ease: "none", delay: gsap.utils.random(0, 6), onComplete: fall },
            );
          fall();
        });
      });
    },
    { scope: root },
  );

  // Abrir el sobre y revelar el contenido.
  const open = () => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setOpened(true);
      return;
    }
    gsap
      .timeline({ onComplete: () => setOpened(true) })
      .to(".env-seal", { scale: 0, rotate: 90, duration: 0.35, ease: "back.in(2)" })
      .to(".env-flap", { rotationX: 180, duration: 0.7, ease: "power2.inOut" }, "-=0.05")
      .set(".env-flap", { zIndex: 0 })
      .to(".env-letter", { y: -150, duration: 0.8, ease: "power3.out" }, "-=0.15")
      .to(".envelope-screen", { autoAlpha: 0, scale: 1.15, duration: 0.7, ease: "power2.in" }, "+=0.3");
  };

  useGSAP(
    () => {
      if (!opened) return;
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from(".inv-hero > *", { y: 40, autoAlpha: 0, stagger: 0.15, duration: 1, ease: "power3.out" });
        gsap.utils.toArray<HTMLElement>(".reveal").forEach((el) => {
          gsap.from(el, { y: 60, autoAlpha: 0, duration: 1, ease: "power3.out", scrollTrigger: { trigger: el, start: "top 85%" } });
        });
        gsap.from(".sched-item", { x: -40, autoAlpha: 0, stagger: 0.18, duration: 0.8, scrollTrigger: { trigger: ".schedule", start: "top 75%" } });
        gsap.fromTo(".sched-line", { scaleY: 0 }, { scaleY: 1, transformOrigin: "top", ease: "none", scrollTrigger: { trigger: ".schedule", start: "top 70%", end: "bottom 60%", scrub: true } });
      });
    },
    { scope: root, dependencies: [opened] },
  );

  return (
    <div ref={root} className="relative min-h-dvh overflow-x-hidden" style={{ background: `linear-gradient(180deg, ${P.ivory}, #f8e6e4 60%, ${P.ivory})`, color: P.ink }}>
      {/* Pétalos */}
      <div aria-hidden className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
        {[...Array(14)].map((_, i) => (
          <span key={i} className="petal absolute top-0 left-0 block size-3 rounded-[60%_0_60%_0]" style={{ background: i % 3 ? P.blush : P.rose, opacity: 0.7 }} />
        ))}
      </div>

      {/* Sobre */}
      {!opened && (
        <div className="envelope-screen fixed inset-0 z-50 grid place-items-center p-6" style={{ background: P.ivory }}>
          <div className="flex flex-col items-center">
            <p className="mb-10 text-center text-sm tracking-[0.3em] uppercase opacity-60">Tienes una invitación</p>
            <button type="button" onClick={open} className="group relative h-52 w-80 [perspective:900px] sm:h-60 sm:w-96" aria-label="Abrir la invitación">
              <div className="env-letter absolute inset-x-5 top-4 bottom-4 rounded-md bg-white p-5 text-center shadow" style={{ zIndex: 1 }}>
                <p className="text-3xl" style={{ fontFamily: SERIF }}>
                  {EVENT.names[0]} & {EVENT.names[1]}
                </p>
                <p className="mt-1 text-xs tracking-widest uppercase opacity-60">nos casamos</p>
              </div>
              <div className="absolute inset-0 rounded-lg" style={{ background: P.rose, zIndex: 2, clipPath: "polygon(0 0, 50% 55%, 100% 0, 100% 100%, 0 100%)" }} />
              <div className="env-flap absolute inset-x-0 top-0 h-[60%] origin-top" style={{ background: "#b85c7b", clipPath: "polygon(0 0, 100% 0, 50% 100%)", zIndex: 3, transformStyle: "preserve-3d" }} />
              <span className="env-seal absolute top-[48%] left-1/2 z-10 grid size-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-xl text-white shadow-lg transition group-hover:scale-110" style={{ background: P.gold, fontFamily: SERIF }}>
                A&D
              </span>
            </button>
            <p className="mt-10 animate-pulse text-sm opacity-60">Toca el sobre para abrirlo</p>
          </div>
        </div>
      )}

      {/* Portada */}
      <section className="inv-hero flex min-h-dvh flex-col items-center justify-center px-6 text-center">
        <p className="text-sm tracking-[0.35em] uppercase opacity-60">Nos casamos</p>
        <h1 className="mt-6 text-[clamp(4rem,14vw,9rem)] leading-none italic" style={{ fontFamily: SERIF }}>
          {EVENT.names[0]} <span style={{ color: P.rose }}>&</span> {EVENT.names[1]}
        </h1>
        <p className="mt-6 text-lg tracking-wide">{EVENT.dateLabel}</p>
        <p className="opacity-70">
          {EVENT.venue} · {EVENT.city}
        </p>
        <div className="mt-10 flex gap-2 sm:gap-4" aria-live="off">
          {count.ready && (
            <>
              <CountUnit value={count.days} label="días" />
              <CountUnit value={count.hours} label="horas" />
              <CountUnit value={count.minutes} label="min" />
              <CountUnit value={count.seconds} label="seg" />
            </>
          )}
        </div>
        <p className="mt-16 animate-bounce text-2xl opacity-50" aria-hidden>
          ↓
        </p>
      </section>

      {/* Mensaje */}
      <section className="reveal mx-auto max-w-2xl px-6 py-20 text-center">
        <p className="text-3xl leading-snug italic sm:text-4xl" style={{ fontFamily: SERIF }}>
          “Hay momentos que merecen ser compartidos con las personas que más queremos. Este es uno de ellos.”
        </p>
      </section>

      {/* Itinerario */}
      <section className="schedule mx-auto max-w-xl px-6 py-16">
        <h2 className="reveal text-center text-5xl" style={{ fontFamily: SERIF }}>
          Itinerario
        </h2>
        <ol className="relative mt-12 space-y-10 pl-10">
          <span className="sched-line absolute top-2 bottom-2 left-3 w-0.5" style={{ background: P.gold }} aria-hidden />
          {SCHEDULE.map((s) => (
            <li key={s.time} className="sched-item relative">
              <span className="absolute top-0 -left-10 grid size-7 place-items-center rounded-full bg-white text-sm shadow ring-2" style={{ ["--tw-ring-color" as string]: P.gold }}>
                {s.icon}
              </span>
              <p className="text-sm font-semibold tracking-widest" style={{ color: P.rose }}>
                {s.time}
              </p>
              <h3 className="text-3xl" style={{ fontFamily: SERIF }}>
                {s.title}
              </h3>
              <p className="opacity-70">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Detalles */}
      <section className="mx-auto grid max-w-4xl gap-6 px-6 py-16 md:grid-cols-3">
        {[
          { icon: "📍", title: "Ubicación", text: `${EVENT.venue}, ${EVENT.city}.`, link: { href: "https://www.google.com/maps/search/San+Crist%C3%B3bal+de+las+Casas+Chiapas", label: "Abrir en Maps" } },
          { icon: "👗", title: "Código de vestimenta", text: "Formal de jardín. Tonos pastel bienvenidos; evita el blanco." },
          { icon: "🎁", title: "Mesa de regalos", text: "Tu presencia es el mejor regalo. Si deseas, habrá un buzón de sobres." },
        ].map((c) => (
          <article key={c.title} className="reveal rounded-[2rem] bg-white/70 p-7 text-center shadow-sm ring-1 ring-black/5">
            <p className="text-4xl">{c.icon}</p>
            <h3 className="mt-3 text-2xl" style={{ fontFamily: SERIF }}>
              {c.title}
            </h3>
            <p className="mt-2 text-sm opacity-75">{c.text}</p>
            {c.link && (
              <a href={c.link.href} target="_blank" rel="noopener" className="mt-4 inline-block text-sm font-semibold underline" style={{ color: P.rose }}>
                {c.link.label} ↗
              </a>
            )}
          </article>
        ))}
      </section>

      {/* Confirmación */}
      <section className="px-6 py-20">
        <h2 className="reveal text-center text-5xl" style={{ fontFamily: SERIF }}>
          ¿Nos acompañas?
        </h2>
        <p className="reveal mt-3 mb-10 text-center opacity-70">Por favor confirma antes del 15 de abril.</p>
        <RsvpForm />
      </section>

      <footer className="px-6 pt-10 pb-28 text-center text-xs opacity-50">Pareja y lugar ficticios · Demo de invitación web con React, Tailwind y GSAP</footer>
    </div>
  );
}
