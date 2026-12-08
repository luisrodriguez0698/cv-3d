"use client";

import { useEffect, useRef, useState } from "react";
import { input, touch } from "@/lib/input";
import { useGame } from "@/store/useGame";
import { cameraControl, toggleCockpit } from "@/lib/cameraControl";
import { cycleWipers, shift, toggleBlinker } from "@/lib/vehicle";
import { useMP } from "@/lib/multiplayer";
import { useRace } from "@/lib/race";
import { useMenu } from "./GameMenu";

/** ¿Pantalla táctil? (se decide en el navegador). */
export function useIsTouch() {
  const [isTouch, setIsTouch] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(pointer: coarse)");
    const update = () => setIsTouch(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return isTouch;
}

/** Estado de cada control táctil; se combina en `touch` en cada cambio. */
const pressed = { left: false, right: false, gas: false, brake: false };
/** Cuánto se pisa cada pedal (0..1): depende de dónde está el dedo (abajo suave, arriba a fondo). */
const pedalAmount = { gas: 0, brake: 0 };

function syncTouch() {
  touch.steer = (pressed.left ? 1 : 0) - (pressed.right ? 1 : 0);
  touch.throttle = (pressed.gas ? pedalAmount.gas : 0) - (pressed.brake ? pedalAmount.brake : 0);
  touch.active = pressed.left || pressed.right || pressed.gas || pressed.brake;
}

/** Pisada mínima (dedo en la parte de abajo del pedal) y a fondo (arriba). */
const PEDAL_MIN = 0.35;

const buzz = () => {
  if ("vibrate" in navigator) navigator.vibrate(8);
};

/**
 * Botón que se mantiene pulsado. Cada botón captura su propio dedo, así se puede
 * girar y acelerar a la vez (multitáctil).
 */
function Hold({
  onChange,
  className,
  style,
  label,
  children,
}: {
  onChange: (down: boolean) => void;
  className: string;
  style?: React.CSSProperties;
  label: string;
  children: React.ReactNode;
}) {
  const [down, setDown] = useState(false);
  const set = (v: boolean) => {
    setDown(v);
    onChange(v);
  };
  return (
    <button
      type="button"
      aria-label={label}
      className={`pointer-events-auto touch-none select-none transition-[transform,filter,background-color] duration-75 ${down ? "scale-95 brightness-125" : ""} ${className}`}
      style={style}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        buzz();
        set(true);
      }}
      onPointerUp={() => set(false)}
      onPointerCancel={() => set(false)}
      onLostPointerCapture={() => set(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

/** Flecha ◀ ▶ grande y translúcida (como en los juegos de carreras). */
function Arrow({ dir }: { dir: "left" | "right" }) {
  return (
    <Hold
      label={dir === "left" ? "Girar a la izquierda" : "Girar a la derecha"}
      onChange={(d) => {
        pressed[dir] = d;
        syncTouch();
      }}
      className="grid place-items-center rounded-[28%] bg-white/15 ring-2 ring-white/40 backdrop-blur-sm"
      style={{ width: "var(--btn-xl)", height: "var(--btn-xl)" }}
    >
      <svg viewBox="0 0 24 24" className="w-1/2 drop-shadow" aria-hidden>
        <path d={dir === "left" ? "M15 4 L7 12 L15 20" : "M9 4 L17 12 L9 20"} fill="none" stroke="white" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </Hold>
  );
}

/**
 * Pedal con estrías (freno / acelerador). Es analógico: tocando abajo se pisa suave y arriba a
 * fondo; deslizando el dedo mientras se mantiene, se dosifica (el relleno muestra cuánto).
 */
function Pedal({ kind }: { kind: "gas" | "brake" }) {
  const gas = kind === "gas";
  const [amount, setAmount] = useState(0);
  const update = (e: React.PointerEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const up = 1 - Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    const v = PEDAL_MIN + (1 - PEDAL_MIN) * Math.min(1, up / 0.85);
    pedalAmount[kind] = v;
    setAmount(v);
    syncTouch();
  };
  const release = () => {
    pressed[kind] = false;
    pedalAmount[kind] = 0;
    setAmount(0);
    syncTouch();
  };
  return (
    <button
      type="button"
      aria-label={gas ? "Acelerar (más arriba, más fuerte)" : "Frenar / marcha atrás (más arriba, más fuerte)"}
      className={`pointer-events-auto relative flex touch-none flex-col items-center justify-end overflow-hidden rounded-2xl pb-[6%] ring-2 backdrop-blur-sm select-none transition-[transform,filter] duration-75 ${amount ? "scale-95 brightness-125" : ""} ${gas ? "bg-mint/25 ring-mint/70" : "bg-coral/25 ring-coral/70"}`}
      style={{ width: "var(--pedal-w)", height: gas ? "var(--pedal-gas-h)" : "var(--pedal-brake-h)" }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        buzz();
        pressed[kind] = true;
        update(e);
      }}
      onPointerMove={(e) => {
        if (pressed[kind]) update(e);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Cuánto se está pisando */}
      <span aria-hidden className={`absolute inset-x-0 bottom-0 transition-[height] duration-75 ${gas ? "bg-mint/55" : "bg-coral/55"}`} style={{ height: `${amount * 100}%` }} />
      {/* Estrías antideslizantes */}
      <span
        aria-hidden
        className="absolute inset-x-[16%] top-[10%] bottom-[30%] rounded-md opacity-70"
        style={{ background: "repeating-linear-gradient(180deg, rgba(255,255,255,0.55) 0 4px, transparent 4px 11px)" }}
      />
      <span className="relative font-display text-[clamp(10px,2.6vh,14px)] font-bold tracking-wider text-white uppercase drop-shadow">{gas ? "Gas" : "Freno"}</span>
    </button>
  );
}

/** Botón redondo (derrape, R, claxon). */
function Round({ label, aria, onChange, size, className = "" }: { label: React.ReactNode; aria: string; onChange: (d: boolean) => void; size: string; className?: string }) {
  return (
    <Hold label={aria} onChange={onChange} className={`grid place-items-center rounded-full font-display font-bold text-white shadow-lg ring-2 ring-white/40 backdrop-blur-sm ${className}`} style={{ width: size, height: size }}>
      {label}
    </Hold>
  );
}

/** Botón pequeño de un toque (direccionales, cámara). */
function Tap({ aria, active, onTap, children }: { aria: string; active?: boolean; onTap: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={aria}
      aria-pressed={active}
      className={`pointer-events-auto grid touch-none place-items-center rounded-full font-display font-bold text-white ring-2 backdrop-blur-sm select-none ${active ? "bg-mint/60 ring-mint" : "bg-ink/45 ring-white/35"}`}
      style={{ width: "var(--btn-tap)", height: "var(--btn-tap)" }}
      onPointerDown={(e) => {
        e.preventDefault();
        buzz();
        onTap();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

/** Direccionales y cámara interior, encima de las flechas. */
function CarButtons() {
  const blinker = useGame((s) => s.blinker);
  const wipers = useGame((s) => s.wipers);
  const [cockpit, setCockpit] = useState(() => cameraControl.mode === "cockpit");
  const arrow = (d: string) => (
    <svg viewBox="0 0 24 24" className="w-[55%]" aria-hidden>
      <path d={d} fill="currentColor" />
    </svg>
  );
  return (
    <div className="flex items-center gap-[2vh] text-[clamp(11px,3vh,16px)]">
      <Tap aria="Direccional izquierda" active={blinker === 1} onTap={() => toggleBlinker(1)}>
        {arrow("M3 12 L11 4 L11 9 L21 9 L21 15 L11 15 L11 20 Z")}
      </Tap>
      <Tap
        aria={cockpit ? "Cámara de fuera" : "Cámara desde el asiento"}
        active={cockpit}
        onTap={() => {
          toggleCockpit();
          setCockpit(cameraControl.mode === "cockpit");
        }}
      >
        🎥
      </Tap>
      <Tap aria={`Limpiaparabrisas: ${["apagado", "lento", "rápido"][wipers]}`} active={wipers > 0} onTap={cycleWipers}>
        <svg viewBox="0 0 24 24" className="w-[60%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
          <path d="M3 18a9 9 0 0 1 18 0" opacity=".45" />
          <path d="M12 18 6 9" />
        </svg>
      </Tap>
      <Tap aria="Direccional derecha" active={blinker === -1} onTap={() => toggleBlinker(-1)}>
        {arrow("M21 12 L13 4 L13 9 L3 9 L3 15 L13 15 L13 20 Z")}
      </Tap>
    </div>
  );
}

/** Controles en pantalla para móvil (pensados para horizontal). */
export default function TouchControls() {
  const isTouch = useIsTouch();
  const phase = useGame((s) => s.phase);
  const openPanel = useGame((s) => s.openPanel);
  const intro = useGame((s) => s.intro);
  const photoMode = useGame((s) => s.photoMode);
  const manual = useGame((s) => s.transmission === "manual");
  // Con un control conectado, los botones en pantalla sobran (se maneja con el control).
  const gamepad = useGame((s) => s.gamepad);
  // Menú de juego, garaje, sala, lobby o resultados: tapan la pantalla y los botones estorban.
  const menuOpen = useMenu((s) => s.open);
  const roomOpen = useMP((s) => s.panelOpen);
  const raceOverlay = useRace((s) => s.stage === "lobby" || s.stage === "loading" || s.stage === "results" || s.stage === "vote");
  const covered = !!openPanel || menuOpen || roomOpen || raceOverlay;

  // Soltar todo si los controles desaparecen (panel abierto, etc.).
  useEffect(() => {
    if (covered) {
      pressed.left = pressed.right = pressed.gas = pressed.brake = false;
      touch.handbrake = false;
      touch.horn = false;
      syncTouch();
    }
  }, [covered]);

  if (!isTouch || gamepad || phase !== "playing" || covered || intro === "playing" || photoMode) return null;

  return (
    <div
      className="pointer-events-none absolute inset-0 z-30"
      style={
        {
          // Tamaños relativos a la altura (en horizontal la altura es lo que escasea).
          "--btn-xl": "clamp(54px, 19vh, 100px)",
          "--pedal-w": "clamp(48px, 13vh, 72px)",
          "--pedal-gas-h": "clamp(92px, 31vh, 168px)",
          "--pedal-brake-h": "clamp(68px, 21vh, 112px)",
          "--btn-round": "clamp(34px, 10vh, 50px)",
          "--btn-drift": "clamp(50px, 16vh, 82px)",
          "--btn-tap": "clamp(30px, 9vh, 42px)",
        } as React.CSSProperties
      }
    >
      {/* Izquierda: dirección */}
      <div className="absolute bottom-[max(12px,env(safe-area-inset-bottom))] left-[max(14px,env(safe-area-inset-left))] flex flex-col items-center gap-[2.5vh]">
        <CarButtons />
        <div className="flex items-end gap-[2.5vh]">
          <Arrow dir="left" />
          <Arrow dir="right" />
        </div>
      </div>

      {/* Derecha: acciones + pedales */}
      <div className="absolute right-[max(14px,env(safe-area-inset-right))] bottom-[max(12px,env(safe-area-inset-bottom))] flex items-end gap-[2vh]">
        <div className="flex flex-col items-center gap-[2.5vh]">
          <div className="flex gap-[2vh]">
            <Round
              aria="Enderezar el coche"
              label={<span className="text-[clamp(12px,3.2vh,18px)]">R</span>}
              size="var(--btn-round)"
              className="bg-ink/55"
              onChange={(d) => {
                if (d) input.resetRequested = true;
              }}
            />
            <Round
              aria="Claxon"
              label={<span className="text-[clamp(14px,3.6vh,20px)]">📯</span>}
              size="var(--btn-round)"
              className="bg-sun/60"
              onChange={(d) => {
                touch.horn = d;
              }}
            />
          </div>
          <Round
            aria="Derrape (freno de mano)"
            label={<span className="text-[clamp(9px,2.2vh,12px)] tracking-wide uppercase">Derrape</span>}
            size="var(--btn-drift)"
            className="bg-grape/55"
            onChange={(d) => {
              touch.handbrake = d;
            }}
          />
        </div>
        <Pedal kind="brake" />
        <div className="flex flex-col items-center gap-[2vh]">
          {manual && (
            <div className="flex gap-[1.5vh] text-[clamp(14px,3.6vh,20px)]">
              <Tap aria="Bajar marcha" onTap={() => shift(-1)}>
                −
              </Tap>
              <Tap aria="Subir marcha" onTap={() => shift(1)}>
                +
              </Tap>
            </div>
          )}
          <Pedal kind="gas" />
        </div>
      </div>
    </div>
  );
}
