"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { RALLY } from "@/lib/world";
import { MEDALS, formatTime, medalFor, rallyClock, useRally } from "@/store/useRally";
import { useTour } from "@/store/useTour";

const CP_COUNT = RALLY.checkpoints.length - 1; // el último es la meta

/** Botón para empezar el rally (en la barra superior y en el menú del celular). */
export function RallyButton({ className = "", onStart }: { className?: string; onStart?: () => void }) {
  const stage = useRally((s) => s.stage);
  const best = useRally((s) => s.best?.time ?? null);
  const touring = useTour((s) => s.active);
  if (stage === "countdown" || stage === "running" || touring) return null;
  return (
    <button
      type="button"
      onClick={(e) => {
        useRally.getState().start();
        onStart?.();
        e.currentTarget.blur();
      }}
      className={`pointer-events-auto inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2 font-display text-sm font-bold text-sun shadow-[0_4px_0_#000] transition-transform hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-[0_1px_0_#000] ${className}`}
      title="Contrarreloj por la isla hasta el mirador"
    >
      🏁 Rally {best !== null && <span className="font-sans text-xs font-semibold text-cream/70">{formatTime(best)}</span>}
    </button>
  );
}

function Countdown() {
  const countdown = useRally((s) => s.countdown);
  const n = Math.ceil(countdown);
  const el = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (el.current) gsap.fromTo(el.current, { scale: 1.8, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.35, ease: "back.out(2)" });
  }, [n]);
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
      <p ref={el} className="font-display text-[clamp(72px,22vh,180px)] leading-none font-bold text-sun [-webkit-text-stroke:3px_#120f1d] drop-shadow-[0_6px_0_rgba(18,15,29,0.5)]">
        {n > 0 ? n : "¡YA!"}
      </p>
      <p className="mt-3 rounded-full bg-ink/80 px-4 py-1 text-sm font-bold text-cream">🏁 Sigue los arcos amarillos hasta la META en el mirador</p>
    </div>
  );
}

function Running({ compact }: { compact: boolean }) {
  const next = useRally((s) => s.next);
  const lastDelta = useRally((s) => s.lastDelta);
  const best = useRally((s) => s.best?.time ?? null);
  const clock = useRef<HTMLSpanElement>(null);
  const delta = useRef<HTMLSpanElement>(null);

  // Reloj en vivo sin re-renderizar.
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      if (clock.current) clock.current.textContent = formatTime(rallyClock.time);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    if (lastDelta !== null && delta.current) gsap.fromTo(delta.current, { scale: 1.4, autoAlpha: 1 }, { scale: 1, duration: 0.3, ease: "back.out(2)" });
  }, [lastDelta, next]);

  return (
    <div className={`pointer-events-none absolute inset-x-0 flex justify-center px-4 ${compact ? "top-[calc(max(8px,env(safe-area-inset-top))+44px)]" : "top-24"}`}>
      <div className="pointer-events-auto flex items-center gap-3 rounded-2xl bg-ink/85 py-1.5 pr-1.5 pl-4 text-cream shadow-xl ring-2 ring-sun backdrop-blur">
        <span className="font-display text-xs font-bold tracking-wider text-sun uppercase">
          {next >= CP_COUNT ? "🏁 Meta" : `CP ${next + 1}/${CP_COUNT}`}
        </span>
        <span ref={clock} className={`font-display font-bold tabular-nums ${compact ? "text-lg" : "text-2xl"}`}>
          0:00.00
        </span>
        {lastDelta !== null && (
          <span ref={delta} key={next} className={`rounded-lg px-1.5 text-sm font-bold tabular-nums ${lastDelta <= 0 ? "bg-mint/25 text-mint" : "bg-coral/25 text-coral"}`}>
            {lastDelta <= 0 ? "−" : "+"}
            {Math.abs(lastDelta).toFixed(2)}
          </span>
        )}
        {best !== null && !compact && <span className="text-xs text-cream/60">👻 {formatTime(best)}</span>}
        <button type="button" onClick={() => useRally.getState().cancel()} className="rounded-xl bg-white/10 px-2.5 py-1 text-xs font-bold hover:bg-white/20" aria-label="Abandonar el rally">
          ✕
        </button>
      </div>
    </div>
  );
}

function Results() {
  const result = useRally((s) => s.result);
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (card.current) gsap.fromTo(card.current, { y: 30, autoAlpha: 0, scale: 0.95 }, { y: 0, autoAlpha: 1, scale: 1, duration: 0.5, ease: "back.out(1.6)" });
  }, [result]);
  if (!result) return null;
  const medal = medalFor(result.time);
  const diff = result.prevBest !== null ? result.time - result.prevBest : null;
  const { close, start } = useRally.getState();
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-4">
      <div ref={card} className="pointer-events-auto w-full max-w-sm rounded-3xl bg-white p-5 text-center text-ink shadow-2xl" role="dialog" aria-label="Resultado del rally">
        <p className="text-xs font-bold tracking-widest text-ink/50 uppercase">Rally contrarreloj</p>
        <p className="mt-1 text-5xl">{medal ? medal.icon : "🏁"}</p>
        <p className="mt-1 font-display text-4xl font-bold tabular-nums">{formatTime(result.time)}</p>
        <p className="mt-1 text-sm font-bold">
          {result.record ? (
            <span className="text-mint">🏆 ¡Nuevo récord!{diff !== null && ` (−${Math.abs(diff).toFixed(2)} s)`}</span>
          ) : (
            <span className="text-ink/60">
              Récord: {formatTime(result.prevBest!)} (+{diff!.toFixed(2)} s)
            </span>
          )}
        </p>
        <div className="mt-3 flex justify-center gap-2 text-xs">
          {MEDALS.map((m) => (
            <span key={m.id} className={`rounded-full px-2 py-1 font-bold ${medal?.id === m.id ? "bg-sun/30 text-ink" : "bg-ink/5 text-ink/50"}`}>
              {m.icon} {m.max} s
            </span>
          ))}
        </div>
        {result.record && <p className="mt-2 text-xs text-ink/55">👻 Tu fantasma correrá contigo la próxima vez</p>}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" onClick={start} className="rounded-xl bg-ink px-4 py-2.5 text-sm font-bold text-sun">
            🔁 Otra vez
          </button>
          <button type="button" onClick={close} className="rounded-xl bg-ink/5 px-4 py-2.5 text-sm font-bold">
            Seguir paseando
          </button>
        </div>
      </div>
    </div>
  );
}

/** Capa de interfaz del rally: cuenta atrás, cronómetro y resultado. */
export default function RallyHUD({ compact }: { compact: boolean }) {
  const stage = useRally((s) => s.stage);
  if (stage === "countdown") return <Countdown />;
  if (stage === "running") return <Running compact={compact} />;
  if (stage === "finished") return <Results />;
  return null;
}
