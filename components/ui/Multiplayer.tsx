"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_NAME, PAINTS, createRoom, inviteLink, joinRoom, leaveRoom, normalizeCode, sendChat, useMP } from "@/lib/multiplayer";

/**
 * Interfaz del multijugador: botón de la barra, panel de sala (nombre, color, crear / unirse,
 * invitar) y chat escrito.
 */

/** Botón de la barra superior: "En línea" o el código de la sala con los jugadores conectados. */
export function MultiplayerButton({ className = "" }: { className?: string }) {
  const status = useMP((s) => s.status);
  const code = useMP((s) => s.code);
  const count = useMP((s) => s.players.length + 1);
  const open = () => useMP.getState().setPanelOpen(true);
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

function Swatches() {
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
                </li>
              ))}
            </ul>
            <p className="mb-3 text-xs text-ink/60">💬 Pulsa Enter para escribir en el chat.</p>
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
