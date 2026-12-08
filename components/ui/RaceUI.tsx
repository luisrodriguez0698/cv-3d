"use client";

import { useEffect, useState } from "react";
import { useMP } from "@/lib/multiplayer";
import { RACE_COUNTDOWN, TRACKS, TRACK_IDS, isHost, lapsFor, leaveRace, openLobby, raceClock, setConfig, setReady, standings, startRace, useRace, type DamageMode } from "@/lib/race";
import { envLabel } from "@/lib/envSync";

/**
 * Interfaz de las carreras en línea: lobby (pista, vueltas, daños, choques y "listo"),
 * marcador en pantalla (posición, vuelta, tiempo, cuenta regresiva) y podio final.
 */

export const fmtTime = (t: number) => {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
};

function usePlayerInfo() {
  const players = useMP((s) => s.players);
  const selfId = useMP((s) => s.selfId);
  const name = useMP((s) => s.name);
  const color = useMP((s) => s.color);
  return (id: string) => (id === selfId ? { name: name.trim() || "Tú", color, me: true } : { ...(players.find((p) => p.id === id) ?? { name: "?", color: "#999" }), me: false });
}

const DAMAGE: Record<DamageMode, { label: string; desc: string }> = {
  off: { label: "Sin daños", desc: "Solo abolladuras: nadie se destruye." },
  arcade: { label: "Arcade", desc: "Si te destruyes, reapareces en el último checkpoint en 1.5 s." },
  real: { label: "Realista", desc: "Como en el mundo abierto: destruido pierdes 4 s." },
};

function Seg<T extends string | number>({ options, value, onPick, disabled }: { options: [T, string][]; value: T; onPick: (v: T) => void; disabled: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(([v, label]) => (
        <button
          key={String(v)}
          type="button"
          disabled={disabled}
          onClick={() => onPick(v)}
          className={`rounded-full px-3 py-1.5 text-xs font-bold transition disabled:cursor-default ${v === value ? "bg-ink text-cream" : "bg-white text-ink ring-1 ring-ink/10 enabled:hover:bg-ink/5"} ${disabled && v !== value ? "opacity-50" : ""}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

const Label = ({ children }: { children: React.ReactNode }) => <p className="mt-3 mb-1.5 text-[11px] font-bold tracking-wider text-ink/50 uppercase">{children}</p>;

function Lobby() {
  const config = useRace((s) => s.config);
  const ready = useRace((s) => s.ready);
  const players = useMP((s) => s.players);
  const selfId = useMP((s) => s.selfId);
  useMP((s) => s.hostId);
  const host = isHost();
  const info = usePlayerInfo();
  const track = TRACKS[config.track];
  const ids = [selfId ?? "", ...players.map((p) => p.id)];
  const hostId = useMP.getState().hostId;
  const meReady = !!(selfId && ready[selfId]);
  const readyCount = players.filter((p) => ready[p.id]).length + 1;
  const ti = TRACK_IDS.indexOf(config.track);
  const step = (d: number) => setConfig({ track: TRACK_IDS[(ti + d + TRACK_IDS.length) % TRACK_IDS.length]! });

  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-sm">
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-3xl bg-cream p-5 text-ink shadow-2xl">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold">🏁 Carrera en línea</h2>
          <span className="rounded-full bg-white px-3 py-1 text-xs font-bold ring-1 ring-ink/10">Sala {useMP.getState().code}</span>
        </div>
        {!host && <p className="mb-2 rounded-xl bg-white px-3 py-2 text-xs text-ink/70">El anfitrión elige la pista y da la salida. Marca «Estoy listo» para correr.</p>}

        <Label>Pista</Label>
        <div className="flex items-center gap-2 rounded-2xl bg-white p-3 ring-1 ring-ink/10">
          {host && (
            <button type="button" onClick={() => step(-1)} className="size-9 shrink-0 rounded-full bg-ink/5 text-lg font-bold" aria-label="Pista anterior">
              ◀
            </button>
          )}
          <div className="flex-1 text-center">
            <p className="text-3xl" aria-hidden>
              {track.emoji}
            </p>
            <p className="font-display text-lg font-bold">{track.name}</p>
            <p className="text-xs text-ink/60">
              {track.desc} · {track.loop ? "circuito" : "punto a punto"} · {track.checkpoints.length} checkpoints
            </p>
          </div>
          {host && (
            <button type="button" onClick={() => step(1)} className="size-9 shrink-0 rounded-full bg-ink/5 text-lg font-bold" aria-label="Pista siguiente">
              ▶
            </button>
          )}
        </div>

        {track.loop && (
          <>
            <Label>Vueltas</Label>
            <Seg options={[[1, "1"], [2, "2"], [3, "3"], [5, "5"]]} value={config.laps} onPick={(v) => setConfig({ laps: v })} disabled={!host} />
          </>
        )}
        <Label>Daños</Label>
        <Seg options={(Object.keys(DAMAGE) as DamageMode[]).map((k) => [k, DAMAGE[k].label])} value={config.damage} onPick={(v) => setConfig({ damage: v })} disabled={!host} />
        <p className="mt-1 text-xs text-ink/60">{DAMAGE[config.damage].desc}</p>
        <Label>Choques entre jugadores</Label>
        <Seg
          options={[
            ["normal", "Normales"],
            ["ghost", "Fantasma"],
          ]}
          value={config.ghost ? "ghost" : "normal"}
          onPick={(v) => setConfig({ ghost: v === "ghost" })}
          disabled={!host}
        />
        <p className="mt-1 text-xs text-ink/60">{config.ghost ? "Nadie choca con nadie: carrera limpia." : "Puedes empujar a los demás (los primeros 5 s siempre son fantasma)."}</p>
        <Label>Clima</Label>
        <p className="rounded-xl bg-white px-3 py-2 text-xs text-ink/70 ring-1 ring-ink/10">🎲 Aleatorio: se sortea al dar la salida (día, atardecer o noche, con o sin lluvia). Al terminar vuelve el clima del mundo.</p>

        <Label>Pilotos</Label>
        <ul className="space-y-1">
          {ids.map((id) => {
            const p = info(id);
            const isH = id === hostId;
            const ok = isH || ready[id];
            return (
              <li key={id} className="flex items-center gap-2 rounded-xl bg-white px-3 py-1.5 text-sm font-bold ring-1 ring-ink/10">
                <span className="size-3 rounded-full" style={{ background: p.color }} />
                <span className="flex-1">
                  {p.name} {p.me && <span className="text-ink/40">(tú)</span>} {isH && <span className="text-ink/40">· anfitrión</span>}
                </span>
                <span className={ok ? "text-[#1a9e72]" : "text-ink/40"}>{ok ? "✓ listo" : "… esperando"}</span>
              </li>
            );
          })}
        </ul>
        {players.length === 0 && <p className="mt-2 text-xs text-ink/60">Comparte el código de la sala para que entren tus amigos (o corre tú solo para probar la pista).</p>}

        <div className="mt-4 flex gap-2">
          <button type="button" onClick={() => leaveRace()} className="rounded-xl bg-ink/10 px-4 py-2.5 text-sm font-bold">
            {host ? "Cancelar" : "Salir"}
          </button>
          {host ? (
            <button type="button" onClick={startRace} className="flex-1 rounded-xl bg-coral px-3 py-2.5 font-bold text-white shadow">
              🚦 ¡Empezar! ({readyCount} piloto{readyCount > 1 ? "s" : ""})
            </button>
          ) : (
            <button type="button" onClick={() => setReady(!meReady)} className={`flex-1 rounded-xl px-3 py-2.5 font-bold shadow ${meReady ? "bg-[#22c38e] text-white" : "bg-coral text-white"}`}>
              {meReady ? "✓ Listo (esperando salida)" : "🙋 Estoy listo"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Marcador en pantalla durante la carrera. */
function RaceHUD({ compact }: { compact: boolean }) {
  const stage = useRace((s) => s.stage);
  const config = useRace((s) => s.config);
  const lap = useRace((s) => s.lap);
  const next = useRace((s) => s.next);
  const goAt = useRace((s) => s.goAt);
  const raceEnv = useRace((s) => s.env);
  useRace((s) => s.progress);
  const selfId = useMP((s) => s.selfId);
  const info = usePlayerInfo();
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 100);
    return () => clearInterval(id);
  }, []);
  const track = TRACKS[config.track];
  const total = lapsFor(config);
  const order = standings();
  const pos = order.indexOf(selfId ?? "") + 1;
  const finished = next >= track.checkpoints.length;

  if (stage === "countdown") {
    const left = Math.ceil((goAt - performance.now()) / 1000);
    return (
      <div className="pointer-events-none absolute inset-x-0 top-[28%] z-30 flex flex-col items-center gap-2">
        <p className="rounded-2xl bg-ink/80 px-4 py-1.5 text-sm font-bold text-cream">
          {track.emoji} {track.name} {track.loop ? `· ${total} vuelta${total > 1 ? "s" : ""}` : ""}
        </p>
        {raceEnv && <p className="rounded-xl bg-ink/70 px-3 py-1 text-xs font-bold text-cream">Clima: {envLabel(raceEnv)}</p>}
        <p key={left} className="font-display text-8xl font-bold text-white drop-shadow-[0_4px_0_rgba(0,0,0,0.35)]">
          {left > RACE_COUNTDOWN - 1 ? "🚦" : left > 0 ? left : "¡YA!"}
        </p>
      </div>
    );
  }
  return (
    <div className={`pointer-events-none absolute z-30 flex flex-col items-center gap-1.5 ${compact ? "top-12 left-1/2 -translate-x-1/2" : "top-20 left-1/2 -translate-x-1/2"}`}>
      <div className="flex items-center gap-3 rounded-2xl bg-ink/80 px-4 py-2 text-cream shadow-lg backdrop-blur">
        <div className="text-center">
          <p className="text-[10px] font-bold tracking-wider text-cream/60 uppercase">Pos</p>
          <p className="font-display text-2xl leading-none font-bold">
            {pos}
            <span className="text-sm text-cream/60">/{order.length}</span>
          </p>
        </div>
        {track.loop && (
          <div className="text-center">
            <p className="text-[10px] font-bold tracking-wider text-cream/60 uppercase">Vuelta</p>
            <p className="font-display text-2xl leading-none font-bold">
              {Math.min(lap, total)}
              <span className="text-sm text-cream/60">/{total}</span>
            </p>
          </div>
        )}
        <div className="text-center">
          <p className="text-[10px] font-bold tracking-wider text-cream/60 uppercase">{finished ? "Tu tiempo" : "Tiempo"}</p>
          <p className="font-display text-2xl leading-none font-bold tabular-nums">{fmtTime(finished ? (useRace.getState().progress[selfId ?? ""]?.finished ?? raceClock.time) : raceClock.time)}</p>
        </div>
      </div>
      {!compact && (
        <ol className="flex flex-col gap-0.5">
          {order.slice(0, 6).map((id, i) => {
            const p = info(id);
            const done = useRace.getState().progress[id]?.finished;
            return (
              <li key={id} className={`flex items-center gap-2 rounded-full px-2.5 py-0.5 text-xs font-bold ${p.me ? "bg-white text-ink" : "bg-ink/60 text-cream"}`}>
                <span className="w-3 text-right">{i + 1}</span>
                <span className="size-2.5 rounded-full" style={{ background: p.color }} />
                <span>{p.name}</span>
                {done != null && <span className="opacity-70">🏁 {fmtTime(done)}</span>}
              </li>
            );
          })}
        </ol>
      )}
      {finished && <p className="rounded-full bg-[#22c38e] px-3 py-1 text-xs font-bold text-white">🏁 ¡Terminaste! Esperando a los demás…</p>}
    </div>
  );
}

function Results() {
  const results = useRace((s) => s.results);
  const config = useRace((s) => s.config);
  const info = usePlayerInfo();
  useMP((s) => s.hostId);
  const host = isHost();
  const medals = ["🥇", "🥈", "🥉"];
  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-3xl bg-cream p-5 text-center text-ink shadow-2xl">
        <p className="text-5xl" aria-hidden>
          🏆
        </p>
        <h2 className="font-display text-2xl font-bold">Resultados</h2>
        <p className="mb-3 text-xs text-ink/60">
          {TRACKS[config.track].emoji} {TRACKS[config.track].name}
        </p>
        <ol className="space-y-1.5 text-left">
          {results.map((r, i) => {
            const p = info(r.id);
            return (
              <li key={r.id} className={`flex items-center gap-2 rounded-xl px-3 py-2 font-bold ring-1 ring-ink/10 ${p.me ? "bg-white shadow" : "bg-white/60"}`}>
                <span className="w-7 text-xl">{medals[i] ?? `${i + 1}.`}</span>
                <span className="size-3 rounded-full" style={{ background: p.color }} />
                <span className="flex-1">
                  {p.name} {p.me && <span className="text-ink/40">(tú)</span>}
                </span>
                <span className="tabular-nums">{r.time != null ? fmtTime(r.time) : "No terminó"}</span>
              </li>
            );
          })}
        </ol>
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={() => leaveRace()} className="flex-1 rounded-xl bg-ink/10 px-3 py-2.5 text-sm font-bold">
            Volver al mundo
          </button>
          {host && (
            <button type="button" onClick={() => openLobby()} className="flex-1 rounded-xl bg-coral px-3 py-2.5 font-bold text-white shadow">
              🔁 Revancha
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function RaceUI({ compact = false }: { compact?: boolean }) {
  const stage = useRace((s) => s.stage);
  if (stage === "lobby") return <Lobby />;
  if (stage === "countdown" || stage === "running") return <RaceHUD compact={compact} />;
  if (stage === "results") return <Results />;
  return null;
}
