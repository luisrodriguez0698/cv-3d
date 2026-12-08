"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { gameAudio } from "@/lib/audio";
import { useMP } from "@/lib/multiplayer";
import { useSettings, type Volumes } from "@/lib/settings";
import { disableVoice, enableVoice, micLevel, toggleMute, useVoice } from "@/lib/voice";

/**
 * Ajustes: volumen por tipo de sonido, micrófono y voz, gráficos y opciones de la sala.
 * Se guardan en el dispositivo.
 */

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="rounded-2xl bg-white p-4 ring-1 ring-ink/10">
    <h3 className="mb-3 font-display text-lg font-bold">{title}</h3>
    <div className="space-y-3">{children}</div>
  </section>
);

function Slider({ k, label, hint, disabled = false }: { k: keyof Volumes; label: string; hint?: string; disabled?: boolean }) {
  const value = useSettings((s) => s[k]);
  const set = useSettings((s) => s.set);
  const pct = Math.round(value * 100);
  return (
    <label className={`block ${disabled ? "opacity-40" : ""}`}>
      <span className="mb-1 flex items-baseline justify-between gap-2 text-sm font-bold">
        <span>
          {label} {hint && <span className="text-xs font-normal text-ink/50">· {hint}</span>}
        </span>
        <span className="text-xs text-ink/60 tabular-nums">{pct}%</span>
      </span>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={pct}
        disabled={disabled}
        onChange={(e) => set({ [k]: Number(e.target.value) / 100 } as Partial<Volumes>)}
        className="h-2 w-full cursor-pointer accent-coral"
        aria-label={label}
      />
    </label>
  );
}

function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" onClick={() => onChange(!on)} className="flex w-full items-center justify-between gap-3 text-left" aria-pressed={on}>
      <span className="text-sm font-bold">
        {label}
        {hint && <span className="block text-xs font-normal text-ink/50">{hint}</span>}
      </span>
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-[#22c38e]" : "bg-ink/20"}`}>
        <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </span>
    </button>
  );
}

function Choice<T extends string>({ value, options, onPick }: { value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(([v, label]) => (
        <button key={v} type="button" onClick={() => onPick(v)} className={`rounded-full px-3 py-1.5 text-xs font-bold ${v === value ? "bg-ink text-cream" : "bg-ink/5 text-ink/70 hover:bg-ink/10"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

/** Medidor del micrófono: para comprobar que te escuchan. */
function MicMeter() {
  const bar = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      if (bar.current) bar.current.style.width = `${Math.round(micLevel() * 100)}%`;
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div>
      <p className="mb-1 text-xs text-ink/60">Habla para probar tu micrófono:</p>
      <div className="h-2.5 overflow-hidden rounded-full bg-ink/10">
        <span ref={bar} className="block h-full rounded-full bg-[#22c38e] transition-[width] duration-75" style={{ width: 0 }} />
      </div>
    </div>
  );
}

function VoiceSection() {
  const online = useMP((s) => s.status === "online");
  const enabled = useVoice((s) => s.enabled);
  const muted = useVoice((s) => s.muted);
  const error = useVoice((s) => s.error);
  const [busy, setBusy] = useState(false);
  return (
    <Section title="🎙️ Voz y micrófono">
      {!online && <p className="rounded-xl bg-ink/5 px-3 py-2 text-xs text-ink/70">El chat de voz funciona dentro de una sala. Escuchas a quien esté cerca de ti (unos 70 m).</p>}
      <Toggle
        on={enabled}
        label="Micrófono"
        hint={enabled ? "Activado: los jugadores cercanos te escuchan" : "Desactivado: nadie te escucha y tú no escuchas voces"}
        onChange={async (v) => {
          if (!v) return disableVoice();
          if (!online || busy) return;
          setBusy(true);
          await enableVoice();
          setBusy(false);
        }}
      />
      {busy && <p className="text-xs text-ink/60">Pidiendo permiso del micrófono…</p>}
      {error && <p className="rounded-lg bg-[#ffe2dc] px-2 py-1 text-xs font-bold">{error}</p>}
      {enabled && (
        <>
          <Toggle on={muted} onChange={() => toggleMute()} label="Silenciarme" hint="Sigues escuchando a los demás" />
          <MicMeter />
        </>
      )}
      <Slider k="voice" label="Volumen de las voces" />
    </Section>
  );
}

/** Contador de FPS (si está activado en Ajustes). Verde ≥ 50, ámbar ≥ 30, rojo por debajo. */
export function FpsMeter() {
  const on = useSettings((s) => s.showFps);
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!on) return;
    let raf = 0;
    let frames = 0;
    let worst = 0;
    let last = performance.now();
    let start = last;
    const loop = (t: number) => {
      frames++;
      worst = Math.max(worst, t - last);
      last = t;
      if (t - start >= 500 && el.current) {
        const fps = Math.round((frames * 1000) / (t - start));
        el.current.textContent = `${fps} FPS · peor ${Math.round(worst)} ms`;
        el.current.style.color = fps >= 50 ? "#22c38e" : fps >= 30 ? "#ffb020" : "#ff4a4a";
        frames = 0;
        worst = 0;
        start = t;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [on]);
  if (!on) return null;
  return (
    <div className="pointer-events-none fixed top-[max(64px,calc(env(safe-area-inset-top)+56px))] right-3 z-30 rounded-lg bg-ink/80 px-2 py-1 font-mono text-[11px] font-bold tabular-nums">
      <span ref={el} className="text-cream">… FPS</span>
    </div>
  );
}

export default function SettingsPanel() {
  const muted = useSyncExternalStore(
    (cb) => gameAudio.subscribe(cb),
    () => gameAudio.muted,
    () => false,
  );
  const graphics = useSettings((s) => s.graphics);
  const nameTags = useSettings((s) => s.nameTags);
  const joinNotices = useSettings((s) => s.joinNotices);
  const showFps = useSettings((s) => s.showFps);
  const guides = useSettings((s) => s.guides);
  const set = useSettings((s) => s.set);
  const reset = useSettings((s) => s.reset);

  return (
    <div className="grid gap-3 md:grid-cols-2">
      <Section title="🔊 Sonido">
        <Toggle on={!muted} onChange={(v) => gameAudio.setMuted(!v)} label="Sonido del juego" hint="También con la tecla M" />
        <Slider k="master" label="General" disabled={muted} />
        <Slider k="engine" label="Motor" hint="tu camioneta" disabled={muted} />
        <Slider k="effects" label="Efectos" hint="golpes, claxon, derrapes" disabled={muted} />
        <Slider k="ambient" label="Ambiente" hint="lluvia y viento" disabled={muted} />
        <Slider k="players" label="Otros jugadores" hint="sus motores y claxon" disabled={muted} />
      </Section>
      <div className="grid gap-3">
        <VoiceSection />
        <Section title="🎮 Juego">
          <div>
            <p className="mb-1.5 text-sm font-bold">Calidad gráfica</p>
            <Choice
              value={graphics}
              onPick={(v) => set({ graphics: v })}
              options={[
                ["auto", "Automática"],
                ["low", "Baja"],
                ["medium", "Media"],
                ["high", "Alta"],
              ]}
            />
            <p className="mt-1 text-xs text-ink/50">{graphics === "auto" ? "Baja sola si tu equipo no alcanza los cuadros por segundo." : "Fija: no cambia aunque el juego vaya lento."}</p>
          </div>
          <Toggle on={guides} onChange={(v) => set({ guides: v })} label="Flechas de guía" hint="Flecha sobre el coche y camino en el suelo hacia la siguiente zona" />
          <Toggle on={showFps} onChange={(v) => set({ showFps: v })} label="Mostrar FPS" hint="Cuadros por segundo, arriba a la derecha" />
          <Toggle on={nameTags} onChange={(v) => set({ nameTags: v })} label="Nombres sobre los coches" hint="De los demás jugadores" />
          <Toggle on={joinNotices} onChange={(v) => set({ joinNotices: v })} label="Avisos de entrada y salida" hint="En el chat de la sala" />
        </Section>
        <button type="button" onClick={reset} className="rounded-xl bg-ink/5 px-3 py-2 text-sm font-bold text-ink/70 hover:bg-ink/10">
          ↺ Restablecer ajustes
        </button>
      </div>
    </div>
  );
}
