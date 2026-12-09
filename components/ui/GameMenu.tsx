"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { cameraControl } from "@/lib/cameraControl";
import { ACCENTS, RIMS, RIM_COLORS, STICKERS, VEHICLES, type CarConfig, type RimStyle, type Sticker, type VehicleType } from "@/lib/garage";
import { MAX_NAME, PAINTS, useMP } from "@/lib/multiplayer";
import { leaveRace, openLobby, useRace } from "@/lib/race";
import { useRally } from "@/store/useRally";
import { useTour } from "@/store/useTour";
import OnlineTab from "./OnlineTab";
import SettingsPanel from "./Settings";

/**
 * Menú "Jugar": Un jugador (mundo abierto, contrarreloj, recorrido guiado), Multijugador (sala de
 * espera, invitar amigos, carreras en línea), garaje y ajustes.
 * y el garaje (vehículo, colores, rines, stickers y accesorios) con la camioneta a la vista.
 */

export type Tab = "solo" | "online" | "garaje" | "ajustes";
/** Pestaña por defecto: Multijugador si ya estás en una sala, si no Un jugador. */
const defaultTab = (): Tab => (useMP.getState().code ? "online" : "solo");
export const useMenu = create<{ open: boolean; tab: Tab; show: (tab?: Tab) => void; hide: () => void }>((set) => ({
  open: false,
  tab: "solo",
  show: (tab) => set({ open: true, tab: tab ?? defaultTab() }),
  hide: () => {
    menuClosedAt.t = performance.now();
    set({ open: false });
  },
}));
/** Cuándo se cerró el menú (para que el mismo Esc no abra además el menú de pausa). */
export const menuClosedAt = { t: 0 };

/** Si el anfitrión te jala a una carrera con el menú abierto, el menú se cierra para ver la sala. */
if (typeof window !== "undefined") {
  useRace.subscribe((st, prev) => {
    if (prev.stage === "off" && st.stage !== "off" && useMenu.getState().open) useMenu.getState().hide();
  });
}

export function PlayButton({ className = "" }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        useMenu.getState().show();
        e.currentTarget.blur();
      }}
      className={`flex items-center gap-1.5 rounded-full bg-ink px-4 py-1.5 text-sm font-bold text-cream shadow-lg transition hover:-translate-y-0.5 ${className}`}
    >
      🎮 Jugar
    </button>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center gap-2 text-[11px] font-bold text-ink/60">
      <span className="w-20 shrink-0">{label}</span>
      <div className="flex gap-0.5">
        {[1, 2, 3, 4, 5].map((i) => (
          <span key={i} className={`h-1.5 w-4 rounded-full ${i <= value ? "bg-coral" : "bg-ink/10"}`} />
        ))}
      </div>
    </div>
  );
}

function ModeCard({ emoji, title, desc, tag, onClick, accent }: { emoji: string; title: string; desc: string; tag: string; onClick: () => void; accent: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex flex-col items-start gap-1 rounded-2xl bg-white p-4 text-left [@media(max-height:480px)]:p-3 shadow ring-1 ring-ink/10 transition hover:-translate-y-1 hover:shadow-xl focus-visible:ring-2 focus-visible:ring-coral"
      style={{ borderBottom: `4px solid ${accent}` }}
    >
      <span className="text-4xl transition group-hover:scale-110 [@media(max-height:480px)]:text-2xl" aria-hidden>
        {emoji}
      </span>
      <span className="font-display text-lg leading-tight font-bold">{title}</span>
      <span className="text-xs leading-snug text-ink/60 [@media(max-height:480px)]:hidden">{desc}</span>
      <span className="mt-auto rounded-full bg-ink/5 px-2 py-0.5 text-[11px] font-bold text-ink/60">{tag}</span>
    </button>
  );
}

function SoloModes() {
  const hide = useMenu((s) => s.hide);
  const code = useMP((s) => s.code);
  const stopRaces = () => {
    if (useRace.getState().stage !== "off") leaveRace();
    if (useRally.getState().stage !== "idle") useRally.getState().cancel();
  };
  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <ModeCard
          emoji="🗺️"
          title="Mundo abierto"
          desc="Explora la isla, la sierra y el desierto a tu ritmo (y personaliza tu vehículo)"
          tag={code ? `👥 Con tu sala ${code}` : "👤 Libre"}
          accent="#22c38e"
          onClick={() => {
            stopRaces();
            hide();
          }}
        />
        <ModeCard
          emoji="⏱️"
          title="Contrarreloj"
          desc="Solo contra el reloj en los 3 circuitos del mundo de carreras"
          tag="👤 Mejores tiempos"
          accent="#ffb020"
          onClick={() => {
            stopRaces();
            hide();
            openLobby(true);
          }}
        />
        <ModeCard
          emoji="🎓"
          title="Recorrido guiado"
          desc="Conoce mi CV en 2 minutos, con piloto automático"
          tag="👤 2 min"
          accent="#4f8cff"
          onClick={() => {
            stopRaces();
            hide();
            useTour.getState().start();
          }}
        />
      </div>
      <button
        type="button"
        onClick={() => useMenu.setState({ tab: "online" })}
        className="mt-4 flex w-full items-center justify-between gap-2 rounded-2xl [@media(max-height:480px)]:mt-2 [@media(max-height:480px)]:py-2 bg-white/70 px-4 py-3 text-left text-sm ring-1 ring-ink/10 transition hover:bg-white"
      >
        <span>👥 ¿Con amigos? Crea una sala, invítalos y compitan en carreras en línea.</span>
        <span className="shrink-0 rounded-full bg-ink px-3 py-1 font-bold text-cream">Multijugador →</span>
      </button>
    </>
  );
}

function Chip<T extends string>({ value, current, onPick, children }: { value: T; current: T; onPick: (v: T) => void; children: React.ReactNode }) {
  const on = value === current;
  return (
    <button type="button" onClick={() => onPick(value)} className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${on ? "bg-ink text-cream" : "bg-white text-ink ring-1 ring-ink/10 hover:bg-ink/5"}`}>
      {children}
    </button>
  );
}

function Dots({ colors, current, onPick }: { colors: string[]; current: string; onPick: (c: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {colors.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={`Color ${c}`}
          onClick={() => onPick(c)}
          className={`size-7 rounded-full ring-2 ring-offset-2 ring-offset-cream transition ${c === current ? "scale-110 ring-ink" : "ring-transparent hover:scale-105"}`}
          style={{ background: c, boxShadow: "inset 0 -3px 0 rgba(0,0,0,0.2)" }}
        />
      ))}
    </div>
  );
}

const Label = ({ children }: { children: React.ReactNode }) => <p className="mt-3 mb-1.5 text-[11px] font-bold tracking-wider text-ink/50 uppercase">{children}</p>;

function Garage() {
  const car = useMP((s) => s.car);
  const color = useMP((s) => s.color);
  const name = useMP((s) => s.name);
  const setCar = useMP((s) => s.setCar);
  const setColor = useMP((s) => s.setColor);
  const setName = useMP((s) => s.setName);
  const set = (patch: Partial<CarConfig>) => setCar(patch);
  const racing = useRace((s) => s.stage === "loading" || s.stage === "countdown" || s.stage === "running");
  return (
    <div>
      <Label>Vehículo</Label>
      <div className="grid grid-cols-2 gap-2">
        {(Object.keys(VEHICLES) as VehicleType[]).map((t) => {
          const v = VEHICLES[t];
          const on = car.type === t;
          return (
            <button
              key={t}
              type="button"
              disabled={racing}
              onClick={() => set({ type: t })}
              className={`rounded-2xl p-3 text-left transition disabled:opacity-50 ${on ? "bg-ink text-cream shadow-lg" : "bg-white ring-1 ring-ink/10 hover:-translate-y-0.5"}`}
            >
              <span className="text-2xl" aria-hidden>
                {v.emoji}
              </span>
              <span className="block font-display font-bold">{v.name}</span>
              <span className={`block text-[11px] leading-snug ${on ? "text-cream/70" : "text-ink/55"}`}>{v.desc}</span>
            </button>
          );
        })}
      </div>
      {racing && <p className="mt-1 text-xs text-ink/60">No se puede cambiar de vehículo en plena carrera.</p>}
      <div className="mt-3 grid gap-1 rounded-2xl bg-white p-3 ring-1 ring-ink/10">
        <Stat label="Velocidad" value={VEHICLES[car.type].stats.velocidad} />
        <Stat label="Aceleración" value={VEHICLES[car.type].stats.aceleracion} />
        <Stat label="Agarre" value={VEHICLES[car.type].stats.agarre} />
        <Stat label="Todoterreno" value={VEHICLES[car.type].stats.todoterreno} />
      </div>

      <Label>Pintura</Label>
      <Dots colors={PAINTS} current={color} onPick={setColor} />
      <Label>Color secundario (techo, stickers)</Label>
      <Dots colors={ACCENTS} current={car.accent} onPick={(c) => set({ accent: c })} />

      <Label>Rines</Label>
      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(RIMS) as RimStyle[]).map((r) => (
          <Chip key={r} value={r} current={car.rim} onPick={(v) => set({ rim: v })}>
            {RIMS[r]}
          </Chip>
        ))}
      </div>
      {car.rim !== "cromo" && (
        <div className="mt-2">
          <Dots colors={RIM_COLORS} current={car.rimColor} onPick={(c) => set({ rimColor: c })} />
        </div>
      )}

      <Label>Stickers</Label>
      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(STICKERS) as Sticker[]).map((k) => (
          <Chip key={k} value={k} current={car.sticker} onPick={(v) => set({ sticker: v })}>
            {STICKERS[k]}
          </Chip>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-2 text-sm font-bold">
        <span>Número</span>
        <button type="button" className="size-8 rounded-full bg-white ring-1 ring-ink/10" onClick={() => set({ number: Math.max(0, car.number - 1) })} aria-label="Menos">
          −
        </button>
        <span className="w-10 text-center font-display text-lg">{car.number || "—"}</span>
        <button type="button" className="size-8 rounded-full bg-white ring-1 ring-ink/10" onClick={() => set({ number: Math.min(99, car.number + 1) })} aria-label="Más">
          +
        </button>
        <button type="button" className="ml-1 rounded-full bg-white px-2 py-1 text-xs ring-1 ring-ink/10" onClick={() => set({ number: 1 + Math.floor(Math.random() * 99) })}>
          🎲
        </button>
      </div>

      <Label>Accesorios</Label>
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ["lightbar", "💡 Barra de luces"],
            ["snorkel", "🌊 Snorkel"],
            ["rack", "🧳 Portaequipajes"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => set({ [k]: !car[k] } as Partial<CarConfig>)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold ${car[k] ? "bg-[#22c38e] text-white" : "bg-white text-ink/60 ring-1 ring-ink/10"}`}
          >
            {label}
          </button>
        ))}
      </div>

      <Label>Tu nombre de piloto</Label>
      <input value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} className="w-full rounded-xl bg-white px-3 py-2 font-bold ring-1 ring-ink/15 outline-none focus:ring-2 focus:ring-coral" />
    </div>
  );
}

export default function GameMenu() {
  const open = useMenu((s) => s.open);
  const tab = useMenu((s) => s.tab);
  const hide = useMenu((s) => s.hide);
  const garage = open && tab === "garaje";

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, hide]);

  // Garaje: la cámara gira para ver la camioneta de tres cuartos mientras se personaliza.
  useEffect(() => {
    if (!garage) return;
    // Vista inicial de tres cuartos; después se puede girar arrastrando (y acercar con la rueda).
    cameraControl.yawOffset = 2.35;
    cameraControl.pitchOffset = 0.12;
    cameraControl.zoom = 1.15;
    cameraControl.lastInput = performance.now();
    const id = setInterval(() => {
      cameraControl.lastInput = performance.now();
    }, 250);
    const prevMode = cameraControl.mode;
    cameraControl.mode = "chase";
    return () => {
      clearInterval(id);
      cameraControl.mode = prevMode;
      cameraControl.recenterNow = true;
    };
  }, [garage]);

  if (!open) return null;
  const tabs = (
    <div className="flex min-w-0 gap-1 overflow-x-auto rounded-full bg-ink/5 p-1 [scrollbar-width:none]">
      {(
        [
          ["solo", "👤", "Un jugador", true],
          ["online", "👥", "Multijugador", true],
          ["garaje", "🛠️", "Garaje", false],
          ["ajustes", "⚙️", "Ajustes", false],
        ] as const
      ).map(([t, icon, label, always]) => (
        <button
          key={t}
          type="button"
          aria-label={label}
          onClick={() => useMenu.setState({ tab: t })}
          className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-bold whitespace-nowrap transition sm:px-4 ${tab === t ? "bg-white text-ink shadow" : "text-ink/60"}`}
        >
          {icon} <span className={tab === t ? "" : garage ? "hidden" : always ? "" : "hidden sm:inline"}>{label}</span>
        </button>
      ))}
    </div>
  );
  const header = (
    <div className="mb-4 flex items-center justify-between gap-3 [@media(max-height:480px)]:mb-2">
      {tabs}
      <button type="button" onClick={hide} className="rounded-full px-2 text-2xl leading-none text-ink/60 hover:text-ink" aria-label="Cerrar">
        ×
      </button>
    </div>
  );

  if (garage)
    return (
      <div className="pointer-events-auto fixed inset-y-0 right-0 z-40 w-[min(400px,92vw)] overflow-x-hidden overflow-y-auto bg-cream/95 p-5 [@media(max-height:480px)]:p-3 text-ink shadow-2xl backdrop-blur">
        {header}
        <Garage />
        <button type="button" onClick={hide} className="mt-5 w-full rounded-xl bg-coral px-3 py-2.5 font-bold text-white shadow">
          ✓ Listo, ¡a manejar!
        </button>
      </div>
    );

  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-sm" onPointerDown={(e) => e.target === e.currentTarget && hide()}>
      <div className="max-h-[92dvh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-cream p-5 text-ink shadow-2xl [@media(max-height:480px)]:p-3">
        {header}
        {tab === "ajustes" ? (
          <SettingsPanel />
        ) : tab === "online" ? (
          <OnlineTab onClose={hide} />
        ) : (
          <>
            <h2 className="mb-3 font-display text-2xl font-bold [@media(max-height:480px)]:hidden">¿Qué quieres hacer?</h2>
            <SoloModes />
          </>
        )}
      </div>
    </div>
  );
}

