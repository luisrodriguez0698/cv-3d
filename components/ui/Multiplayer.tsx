"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_NAME, PAINTS, createRoom, inviteLink, joinRoom, leaveRoom, normalizeCode, remote, sendChat, useMP } from "@/lib/multiplayer";
import { VEHICLES, decodeCar } from "@/lib/garage";
import { carState } from "@/lib/carState";
import { remoteMotion } from "@/lib/carHits";
import { disableVoice, enableVoice, toggleMute, useVoice } from "@/lib/voice";
import { useMenu } from "./GameMenu";

/**
 * Interfaz del multijugador: botón de la barra, panel de sala (nombre, color, crear / unirse,
 * invitar) y chat escrito.
 */

/** Botón de la barra superior: "En línea" o el código de la sala con los jugadores conectados. */
export function MultiplayerButton({ className = "" }: { className?: string }) {
  const status = useMP((s) => s.status);
  const code = useMP((s) => s.code);
  const count = useMP((s) => s.players.length + 1);
  // Abre el menú Jugar en la pestaña Multijugador (sala de espera, invitar, jugadores).
  const open = () => useMenu.getState().show("online");
  const online = status === "online";
  return (
    <button
      type="button"
      onClick={(e) => {
        open();
        e.currentTarget.blur();
      }}
      title="Jugar en línea con amigos"
      className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold shadow-lg backdrop-blur transition hover:-translate-y-0.5 ${online ? "bg-[#22c38e] text-white" : "bg-white/90 text-ink hover:bg-white"} ${className}`}
    >
      <span aria-hidden>👥</span>
      {online ? (
        <span>
          {code} · {count}
        </span>
      ) : status === "connecting" ? (
        <span>Conectando…</span>
      ) : (
        <span>En línea</span>
      )}
    </button>
  );
}

export function Swatches() {
  const color = useMP((s) => s.color);
  const setColor = useMP((s) => s.setColor);
  return (
    <div className="flex flex-wrap gap-2">
      {PAINTS.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={`Color ${c}`}
          onClick={() => setColor(c)}
          className={`size-8 rounded-full ring-2 ring-offset-2 transition ${c === color ? "scale-110 ring-ink" : "ring-transparent hover:scale-105"}`}
          style={{ background: c, boxShadow: "inset 0 -3px 0 rgba(0,0,0,0.2)" }}
        />
      ))}
    </div>
  );
}

/** Botón del micrófono: activar la voz por proximidad, silenciar o apagar. */
export function VoiceButton({ className = "" }: { className?: string }) {
  const enabled = useVoice((s) => s.enabled);
  const muted = useVoice((s) => s.muted);
  const me = useVoice((s) => s.meSpeaking);
  const error = useVoice((s) => s.error);
  const [busy, setBusy] = useState(false);
  if (!enabled)
    return (
      <div className={`pointer-events-auto flex flex-col gap-1 ${className}`}>
        <button
          type="button"
          disabled={busy}
          onClick={async (e) => {
            e.currentTarget.blur();
            setBusy(true);
            await enableVoice();
            setBusy(false);
          }}
          title="Hablar con los jugadores que estén cerca"
          className="w-fit rounded-full bg-ink/70 px-3 py-1.5 text-sm font-bold text-white shadow backdrop-blur hover:bg-ink/85 disabled:opacity-60"
        >
          🎙️ {busy ? "Pidiendo micrófono…" : "Activar voz"}
        </button>
        {error && <p className="max-w-60 rounded-lg bg-[#ffe2dc] px-2 py-1 text-xs font-bold text-ink">{error}</p>}
      </div>
    );
  return (
    <div className={`pointer-events-auto flex w-fit items-center gap-1 rounded-full bg-ink/70 p-1 text-sm font-bold text-white shadow backdrop-blur ${className}`}>
      <button
        type="button"
        onClick={(e) => {
          toggleMute();
          e.currentTarget.blur();
        }}
        title={muted ? "Activar micrófono" : "Silenciar micrófono"}
        className={`rounded-full px-2.5 py-1 transition ${muted ? "bg-[#ff5d5d]" : me ? "bg-[#22c38e]" : "bg-white/15"}`}
      >
        {muted ? "🔇 Silenciado" : me ? "🎙️ Hablando" : "🎙️ Voz activa"}
      </button>
      <button type="button" onClick={() => disableVoice()} title="Apagar la voz" className="rounded-full px-2 py-1 text-white/70 hover:text-white" aria-label="Apagar la voz">
        ×
      </button>
    </div>
  );
}

/** Panel de la sala. */
export function MultiplayerPanel() {
  const open = useMP((s) => s.panelOpen);
  const status = useMP((s) => s.status);
  const code = useMP((s) => s.code);
  const name = useMP((s) => s.name);
  const color = useMP((s) => s.color);
  const players = useMP((s) => s.players);
  const max = useMP((s) => s.max);
  const setName = useMP((s) => s.setName);
  const speaking = useVoice((s) => s.speaking);
  const close = () => useMP.getState().setPanelOpen(false);
  const [joinCode, setJoinCode] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;
  const online = status === "online";

  const copy = async () => {
    if (!code) return;
    const link = inviteLink(code);
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title: "Únete a mi sala", text: `Maneja conmigo en mi CV 3D · sala ${code}`, url: link });
      else await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* cancelado */
    }
  };

  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-sm" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl bg-cream p-5 text-ink shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-xl font-bold">👥 Jugar en línea</h2>
          <button type="button" onClick={close} className="rounded-full px-2 text-2xl leading-none text-ink/60 hover:text-ink" aria-label="Cerrar">
            ×
          </button>
        </div>

        <label className="mb-1 block text-[11px] font-bold tracking-wider text-ink/50 uppercase" htmlFor="mp-name">
          Tu nombre
        </label>
        <input
          id="mp-name"
          value={name}
          maxLength={MAX_NAME}
          onChange={(e) => setName(e.target.value)}
          className="mb-3 w-full rounded-xl bg-white px-3 py-2 font-bold ring-1 ring-ink/15 outline-none focus:ring-2 focus:ring-coral"
          placeholder="Piloto"
        />
        <p className="mb-1 text-[11px] font-bold tracking-wider text-ink/50 uppercase">Color de tu camioneta</p>
        <div className="mb-4">
          <Swatches />
        </div>

        {online && code ? (
          <>
            <div className="mb-3 rounded-2xl bg-white p-4 text-center ring-1 ring-ink/10">
              <p className="text-[11px] font-bold tracking-wider text-ink/50 uppercase">Código de la sala</p>
              <p className="font-display text-4xl font-bold tracking-[0.25em]">{code}</p>
              <button type="button" onClick={copy} className="mt-2 rounded-full bg-coral px-4 py-1.5 text-sm font-bold text-white shadow">
                {copied ? "¡Enlace copiado!" : "🔗 Invitar (copiar enlace)"}
              </button>
            </div>
            <p className="mb-1 text-[11px] font-bold tracking-wider text-ink/50 uppercase">
              Jugadores ({players.length + 1}/{max})
            </p>
            <ul className="mb-4 space-y-1">
              <li className="flex items-center gap-2 rounded-xl bg-white px-3 py-1.5 text-sm font-bold ring-1 ring-ink/10">
                <span className="size-3 rounded-full" style={{ background: color }} />
                {name.trim() || "Piloto"} <span className="text-ink/40">(tú)</span>
              </li>
              {players.map((p) => (
                <li key={p.id} className="flex items-center gap-2 rounded-xl bg-white px-3 py-1.5 text-sm font-bold ring-1 ring-ink/10">
                  <span className="size-3 rounded-full" style={{ background: p.color }} />
                  {p.name}
                  {p.voice && (
                    <span className={`ml-auto text-xs ${speaking[p.id] ? "" : "opacity-40"}`} title="Tiene la voz activada">
                      🎙️
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <div className="mb-3 rounded-2xl bg-white p-3 ring-1 ring-ink/10">
              <p className="mb-2 text-xs leading-relaxed text-ink/70">
                🎙️ <b>Voz por proximidad:</b> escuchas a quien esté cerca de ti (a unos 70 m), más fuerte mientras más cerca. 💬 Enter: chat. 📶 Mantén Tab para ver a los jugadores y su conexión.
              </p>
              <VoiceButton />
            </div>
            <button type="button" onClick={() => leaveRoom()} className="w-full rounded-xl bg-ink/10 px-3 py-2 text-sm font-bold hover:bg-ink/15">
              Salir de la sala
            </button>
          </>
        ) : (
          <>
            {status === "connecting" && <p className="mb-3 rounded-xl bg-white px-3 py-2 text-sm font-bold">Conectando a la sala {code}…</p>}
            {status === "full" && <p className="mb-3 rounded-xl bg-[#ffe2dc] px-3 py-2 text-sm font-bold">Esa sala está llena ({max} jugadores).</p>}
            {status === "error" && <p className="mb-3 rounded-xl bg-[#ffe2dc] px-3 py-2 text-sm font-bold">No se pudo conectar. Revisa tu internet e inténtalo de nuevo.</p>}
            <button
              type="button"
              disabled={status === "connecting"}
              onClick={() => createRoom()}
              className="mb-3 w-full rounded-xl bg-coral px-3 py-2.5 font-bold text-white shadow disabled:opacity-60"
            >
              ✨ Crear sala nueva
            </button>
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
                className="min-w-0 flex-1 rounded-xl bg-white px-3 py-2 text-center font-bold tracking-[0.2em] uppercase ring-1 ring-ink/15 outline-none focus:ring-2 focus:ring-coral"
              />
              <button type="submit" disabled={joinCode.length < 4 || status === "connecting"} className="rounded-xl bg-ink px-4 py-2 font-bold text-cream disabled:opacity-40">
                Unirse
              </button>
            </form>
            <p className="mt-3 text-xs leading-relaxed text-ink/60">Hasta 8 jugadores por sala, desde PC o móvil. Comparte el código o el enlace con tus amigos.</p>
          </>
        )}
      </div>
    </div>
  );
}

/** Chat escrito: últimos mensajes (se desvanecen) y campo para escribir (Enter). */
export function ChatOverlay({ touch = false }: { touch?: boolean }) {
  const online = useMP((s) => s.status === "online");
  const chat = useMP((s) => s.chat);
  const chatOpen = useMP((s) => s.chatOpen);
  const setChatOpen = useMP((s) => s.setChatOpen);
  const [text, setText] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!online) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [online]);
  useEffect(() => {
    if (!chatOpen) return;
    // Un instante después: si no, el mismo Enter que abre el chat lo "envía" vacío y lo cierra.
    const id = setTimeout(() => input.current?.focus(), 60);
    return () => clearTimeout(id);
  }, [chatOpen]);

  if (!online) return null;
  const visible = chat.filter((m) => chatOpen || now - m.at < 12000).slice(-6);

  return (
    <div className={`pointer-events-none absolute z-30 flex w-[min(340px,72vw)] flex-col gap-1 ${touch ? "top-[38%] left-3" : "right-4 bottom-32 items-end"}`}>
      {visible.map((m) => (
        <p key={m.key} className="w-fit max-w-full rounded-xl bg-ink/70 px-2.5 py-1 text-sm leading-snug text-white shadow backdrop-blur [overflow-wrap:anywhere]">
          {m.system ? (
            <span className="text-white/70 italic">
              {m.name && (
                <b className="not-italic" style={{ color: m.color }}>
                  {m.name}{" "}
                </b>
              )}
              {m.text}
            </span>
          ) : (
            <>
              <b style={{ color: m.color }}>{m.name}:</b> {m.text}
            </>
          )}
        </p>
      ))}
      {!chatOpen && <VoiceButton className={touch ? "" : "mb-1"} />}
      {chatOpen ? (
        <form
          className="pointer-events-auto"
          onSubmit={(e) => {
            e.preventDefault();
            sendChat(text);
            setText("");
            setChatOpen(false);
          }}
        >
          <input
            ref={input}
            value={text}
            maxLength={200}
            onChange={(e) => setText(e.target.value)}
            onBlur={() => !text && setChatOpen(false)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setText("");
                setChatOpen(false);
              }
            }}
            placeholder="Escribe y pulsa Enter…"
            className="w-full rounded-xl bg-white/95 px-3 py-2 text-sm text-ink shadow-lg ring-2 ring-coral outline-none"
          />
        </form>
      ) : (
        touch && (
          <button type="button" onClick={() => setChatOpen(true)} className="pointer-events-auto w-fit rounded-full bg-ink/70 px-3 py-1.5 text-sm font-bold text-white shadow backdrop-blur">
            💬 Chat
          </button>
        )
      )}
    </div>
  );
}

/** Calidad de la conexión según la latencia (ms). */
export function quality(ping: number | null, lost: boolean) {
  if (lost) return { bars: 0, color: "#ff5d5d", label: "sin señal" };
  if (ping === null || ping <= 0) return { bars: 2, color: "#9a95a8", label: "midiendo…" };
  if (ping < 80) return { bars: 4, color: "#22c38e", label: "excelente" };
  if (ping < 150) return { bars: 3, color: "#9bd14b", label: "buena" };
  if (ping < 250) return { bars: 2, color: "#ffb020", label: "regular" };
  return { bars: 1, color: "#ff5d5d", label: "mala" };
}

export function Bars({ n, color }: { n: number; color: string }) {
  return (
    <span className="inline-flex items-end gap-[2px]" aria-hidden>
      {[1, 2, 3, 4].map((i) => (
        <span key={i} className="w-[4px] rounded-sm" style={{ height: 3 + i * 3, background: i <= n ? color : "rgba(255,255,255,0.18)" }} />
      ))}
    </span>
  );
}

/** Botón (móvil) para ver la lista de jugadores. */
export function PlayerListButton({ className = "" }: { className?: string }) {
  const online = useMP((s) => s.status === "online");
  const ping = useMP((s) => s.ping);
  if (!online) return null;
  const q = quality(ping, false);
  return (
    <button
      type="button"
      onClick={() => useMP.getState().setListOpen(!useMP.getState().listOpen)}
      className={`pointer-events-auto flex items-center gap-1.5 rounded-full bg-ink/70 px-2.5 py-1.5 text-xs font-bold text-white shadow backdrop-blur ${className}`}
      aria-label="Ver jugadores conectados"
    >
      <Bars n={q.bars} color={q.color} />
      {ping ? `${ping} ms` : "…"}
    </button>
  );
}

/**
 * Lista de jugadores (mantén Tab en PC; botón de señal en móvil): quién está, con qué vehículo,
 * a qué distancia, y la calidad de su conexión (latencia de cada uno con la sala).
 */
export function PlayerList({ touch = false }: { touch?: boolean }) {
  const online = useMP((s) => s.status === "online");
  const open = useMP((s) => s.listOpen);
  const players = useMP((s) => s.players);
  const name = useMP((s) => s.name);
  const color = useMP((s) => s.color);
  const car = useMP((s) => s.car);
  const ping = useMP((s) => s.ping);
  const hostId = useMP((s) => s.hostId);
  const selfId = useMP((s) => s.selfId);
  const code = useMP((s) => s.code);
  const max = useMP((s) => s.max);
  const [, tick] = useState(0);

  // Tab: se muestra mientras se mantiene pulsado.
  useEffect(() => {
    if (!online) return;
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    const down = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || typing(e)) return;
      e.preventDefault();
      if (!e.repeat) useMP.getState().setListOpen(true);
    };
    const up = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      e.preventDefault();
      if (!touch) useMP.getState().setListOpen(false);
    };
    const blur = () => !touch && useMP.getState().setListOpen(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [online, touch]);

  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [open]);

  if (!online || !open) return null;
  const now = performance.now();
  const me = carState.position;
  const rows = [
    { id: selfId ?? "yo", name: name.trim() || "Piloto", color, type: car.type, ping, lost: false, dist: null as number | null, self: true, voice: false },
    ...players.map((p) => {
      const last = remote.get(p.id)?.at(-1);
      const m = remoteMotion.get(p.id);
      return {
        id: p.id,
        name: p.name,
        color: p.color,
        type: decodeCar(p.car).type,
        ping: last ? (last.d[11] ?? null) : null,
        lost: !last || now - last.at > 3500,
        dist: m ? Math.hypot(m.x - me.x, m.z - me.z) : null,
        self: false,
        voice: !!p.voice,
      };
    }),
  ];

  return (
    <div className="pointer-events-none absolute inset-0 z-40 flex items-start justify-center pt-[12vh]">
      <div className="pointer-events-auto w-[min(560px,92vw)] overflow-hidden rounded-2xl bg-ink/85 text-white shadow-2xl ring-1 ring-white/10 backdrop-blur">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5">
          <p className="font-display text-lg font-bold">
            👥 Sala {code} <span className="text-sm font-normal text-white/60">· {players.length + 1}/{max}</span>
          </p>
          {touch ? (
            <button type="button" onClick={() => useMP.getState().setListOpen(false)} className="rounded-full px-2 text-2xl leading-none text-white/70" aria-label="Cerrar">
              ×
            </button>
          ) : (
            <span className="text-xs text-white/50">suelta Tab para cerrar</span>
          )}
        </div>
        <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-x-4 px-4 py-1 text-[11px] font-bold tracking-wider text-white/40 uppercase">
          <span>Piloto</span>
          <span>Vehículo</span>
          <span className="text-right">Distancia</span>
          <span className="text-right">Conexión</span>
        </div>
        <ul className="max-h-[60vh] overflow-y-auto pb-2">
          {rows.map((r) => {
            const q = quality(r.ping, r.lost);
            const v = VEHICLES[r.type];
            return (
              <li key={r.id} className={`grid grid-cols-[1fr_auto_auto_auto] items-center gap-x-4 px-4 py-1.5 text-sm ${r.self ? "bg-white/10" : ""}`}>
                <span className="flex min-w-0 items-center gap-2 font-bold">
                  <span className="size-3 shrink-0 rounded-full" style={{ background: r.color }} />
                  <span className="truncate">{r.name}</span>
                  {r.self && <span className="font-normal text-white/50">(tú)</span>}
                  {r.id === hostId && <span title="Anfitrión">👑</span>}
                  {r.voice && <span title="Voz activa">🎙️</span>}
                </span>
                <span className="text-white/80" title={v.name}>
                  {v.emoji} <span className="hidden sm:inline">{v.name}</span>
                </span>
                <span className="text-right text-white/70 tabular-nums">{r.dist === null ? "—" : `${Math.round(r.dist)} m`}</span>
                <span className="flex items-center justify-end gap-2 tabular-nums" title={q.label}>
                  <span style={{ color: q.color }}>{r.lost ? "sin señal" : r.ping ? `${r.ping} ms` : "…"}</span>
                  <Bars n={q.bars} color={q.color} />
                </span>
              </li>
            );
          })}
        </ul>
        <p className="border-t border-white/10 px-4 py-2 text-[11px] text-white/45">Latencia: lo que tarda un mensaje en ir a la sala y volver. Menos de 150 ms se juega fluido.</p>
      </div>
    </div>
  );
}
