"use client";

import { useEffect, useState } from "react";
import { MAX_NAME, createRoom, inviteLink, joinRoom, leaveRoom, normalizeCode, remote, useMP } from "@/lib/multiplayer";
import { openLobby, useRace } from "@/lib/race";
import { VEHICLES, decodeCar } from "@/lib/garage";
import { useVoice } from "@/lib/voice";
import { Bars, Swatches, VoiceButton, quality } from "./Multiplayer";

/**
 * Pestaña "Multijugador" del menú Jugar: tu perfil, crear o unirse a una sala y, dentro, la sala
 * de espera (código, invitar, jugadores que van llegando con su conexión) y qué hacer juntos.
 */

const Card = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => <div className={`rounded-2xl bg-white p-4 ring-1 ring-ink/10 ${className}`}>{children}</div>;
const Label = ({ children }: { children: React.ReactNode }) => <p className="mb-1.5 text-[11px] font-bold tracking-wider text-ink/50 uppercase">{children}</p>;

function Profile() {
  const name = useMP((s) => s.name);
  const setName = useMP((s) => s.setName);
  return (
    <Card>
      <Label>Tu piloto</Label>
      <input
        value={name}
        maxLength={MAX_NAME}
        onChange={(e) => setName(e.target.value)}
        className="mb-3 w-full rounded-xl bg-cream px-3 py-2 font-bold ring-1 ring-ink/15 outline-none focus:ring-2 focus:ring-coral"
        placeholder="Tu nombre"
        aria-label="Tu nombre"
      />
      <Swatches />
    </Card>
  );
}

/** Sin sala: crear una o entrar con código. */
function Join() {
  const status = useMP((s) => s.status);
  const max = useMP((s) => s.max);
  const code = useMP((s) => s.code);
  const [joinCode, setJoinCode] = useState("");
  const busy = status === "connecting";
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <Profile />
      <div className="grid min-w-0 grid-cols-1 gap-3">
        {busy && <p className="rounded-xl bg-white px-3 py-2 text-sm font-bold">⏳ Conectando{code ? ` a la sala ${code}` : ""}…</p>}
        {status === "full" && <p className="rounded-xl bg-[#ffe2dc] px-3 py-2 text-sm font-bold">Esa sala está llena ({max} jugadores).</p>}
        {status === "error" && <p className="rounded-xl bg-[#ffe2dc] px-3 py-2 text-sm font-bold">No se pudo conectar. Revisa tu internet e inténtalo de nuevo.</p>}
        <button
          type="button"
          disabled={busy}
          onClick={() => createRoom()}
          className="flex flex-col items-start gap-1 rounded-2xl bg-coral p-4 text-left text-white shadow transition hover:-translate-y-0.5 disabled:opacity-60"
        >
          <span className="text-3xl" aria-hidden>
            ✨
          </span>
          <span className="font-display text-lg font-bold">Crear sala</span>
          <span className="text-xs text-white/85">Serás el anfitrión: invitas a tus amigos y tú abres las carreras.</span>
        </button>
        <Card>
          <Label>🔑 Unirse con código</Label>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              joinRoom(joinCode);
            }}
          >
            <input
              value={joinCode}
              onChange={(e) => setJoinCode(normalizeCode(e.target.value))}
              placeholder="CÓDIGO"
              aria-label="Código de la sala"
              size={1}
              className="w-0 min-w-0 flex-1 rounded-xl bg-cream px-3 py-2 text-center font-bold tracking-[0.2em] uppercase ring-1 ring-ink/15 outline-none focus:ring-2 focus:ring-coral"
            />
            <button type="submit" disabled={joinCode.length < 4 || busy} className="rounded-xl bg-ink px-4 py-2 font-bold text-cream disabled:opacity-40">
              Entrar
            </button>
          </form>
          <p className="mt-2 text-xs text-ink/55">O abre el enlace que te mandaron. Hasta {max} jugadores, desde PC o celular.</p>
        </Card>
      </div>
    </div>
  );
}

/** Dentro de una sala: la sala de espera. */
function Lobby({ onClose }: { onClose: () => void }) {
  const code = useMP((s) => s.code)!;
  const players = useMP((s) => s.players);
  const max = useMP((s) => s.max);
  const name = useMP((s) => s.name);
  const color = useMP((s) => s.color);
  const car = useMP((s) => s.car);
  const ping = useMP((s) => s.ping);
  const hostId = useMP((s) => s.hostId);
  const selfId = useMP((s) => s.selfId);
  const speaking = useVoice((s) => s.speaking);
  const hostLobby = useRace((s) => s.hostLobby);
  const stage = useRace((s) => s.stage);
  const [copied, setCopied] = useState<"" | "link" | "code">("");
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);
  const amHost = !!selfId && hostId === selfId;

  const share = async (what: "link" | "code") => {
    const link = inviteLink(code);
    try {
      if (what === "link" && navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title: "Únete a mi sala", text: `Maneja conmigo · sala ${code}`, url: link });
      else await navigator.clipboard.writeText(what === "link" ? link : code);
      setCopied(what);
      setTimeout(() => setCopied(""), 1800);
    } catch {
      /* cancelado */
    }
  };

  const now = performance.now();
  const rows = [
    { id: selfId ?? "yo", name: name.trim() || "Piloto", color, type: car.type, ping, lost: false, me: true, voice: false },
    ...players.map((p) => {
      const last = remote.get(p.id)?.at(-1);
      return { id: p.id, name: p.name, color: p.color, type: decodeCar(p.car).type, ping: last ? (last.d[11] ?? null) : null, lost: !last || now - last.at > 3500, me: false, voice: !!p.voice };
    }),
  ];
  const empty = Math.max(0, Math.min(max, 4) - rows.length);

  return (
    <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <div className="grid min-w-0 grid-cols-1 content-start gap-3">
        <Card className="text-center">
          <Label>Código de la sala</Label>
          <button type="button" onClick={() => share("code")} className="font-display text-4xl font-bold tracking-[0.25em] [@media(max-height:480px)]:text-3xl" title="Copiar código">
            {code}
          </button>
          <div className="mt-2 flex justify-center gap-2">
            <button type="button" onClick={() => share("link")} className="rounded-full bg-coral px-4 py-1.5 text-sm font-bold text-white shadow">
              {copied === "link" ? "✓ ¡Enlace copiado!" : "🔗 Invitar amigos"}
            </button>
            <button type="button" onClick={() => share("code")} className="rounded-full bg-ink/5 px-3 py-1.5 text-sm font-bold">
              {copied === "code" ? "✓ Copiado" : "📋 Código"}
            </button>
          </div>
          <p className="mt-2 text-xs text-ink/55">Mándales el enlace: entran directo a esta sala.</p>
        </Card>
        <Card>
          <Label>¿Qué hacemos?</Label>
          <div className="grid gap-2">
            {amHost ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  openLobby();
                }}
                disabled={stage !== "off"}
                className="rounded-xl bg-coral px-3 py-2.5 text-left font-bold text-white shadow disabled:opacity-50"
              >
                🏁 Abrir carrera
                <span className="block text-xs font-normal text-white/85">{stage !== "off" ? "Ya hay una sesión de carreras en marcha." : "Todos entran solos a la sala de espera de la carrera."}</span>
              </button>
            ) : hostLobby ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  openLobby();
                }}
                className="rounded-xl bg-[#22c38e] px-3 py-2.5 text-left font-bold text-white shadow"
              >
                🟢 Unirme a la carrera
                <span className="block text-xs font-normal text-white/85">El anfitrión ya abrió una.</span>
              </button>
            ) : (
              <p className="rounded-xl bg-cream px-3 py-2.5 text-sm text-ink/70">👑 Esperando a que el anfitrión abra una carrera. Te llevará automáticamente.</p>
            )}
            <button type="button" onClick={onClose} className="rounded-xl bg-ink/5 px-3 py-2.5 text-left font-bold">
              🗺️ Explorar juntos
              <span className="block text-xs font-normal text-ink/60">Maneja por la isla con los demás (voz por cercanía, Enter para el chat).</span>
            </button>
          </div>
        </Card>
      </div>
      <div className="grid min-w-0 grid-cols-1 content-start gap-3">
        <Card>
          <div className="mb-2 flex items-center justify-between">
            <Label>
              Jugadores ({rows.length}/{max})
            </Label>
            <span className="hidden text-[11px] text-ink/45 sm:inline">Tab en el juego: ver conexión</span>
          </div>
          <ul className="space-y-1.5">
            {rows.map((r) => {
              const q = quality(r.ping, r.lost);
              return (
                <li key={r.id} className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold ring-1 ring-ink/10 ${r.me ? "bg-cream" : "bg-white"}`}>
                  <span className="size-3 shrink-0 rounded-full" style={{ background: r.color }} />
                  <span className="min-w-0 flex-1 truncate">
                    {r.name} {r.me && <span className="text-ink/40">(tú)</span>} {r.id === hostId && <span title="Anfitrión">👑</span>}
                  </span>
                  {r.voice && <span className={speaking[r.id] ? "" : "opacity-40"}>🎙️</span>}
                  <span title={VEHICLES[r.type].name}>{VEHICLES[r.type].emoji}</span>
                  <span className="flex items-center gap-1 rounded-md bg-ink px-1.5 py-0.5 text-[10px] text-white tabular-nums" title={q.label}>
                    <Bars n={q.bars} color={q.color} />
                    {r.ping ? `${r.ping}` : "…"}
                  </span>
                </li>
              );
            })}
            {Array.from({ length: empty }, (_, i) => (
              <li key={`e${i}`} className="flex items-center gap-2 rounded-xl border-2 border-dashed border-ink/10 px-3 py-2 text-sm text-ink/35">
                <span className="size-3 rounded-full bg-ink/10" /> Esperando jugador…
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <Label>🎙️ Voz por cercanía</Label>
          <VoiceButton />
        </Card>
        <button type="button" onClick={() => leaveRoom()} className="rounded-xl bg-ink/10 px-3 py-2 text-sm font-bold hover:bg-ink/15">
          🚪 Salir de la sala
        </button>
      </div>
    </div>
  );
}

export default function OnlineTab({ onClose }: { onClose: () => void }) {
  const online = useMP((s) => s.status === "online" && !!s.code);
  return online ? <Lobby onClose={onClose} /> : <Join />;
}
