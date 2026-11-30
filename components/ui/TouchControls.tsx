"use client";

import { useEffect, useRef, useState } from "react";
import { input, touch } from "@/lib/input";
import { useGame } from "@/store/useGame";

const RADIUS = 56;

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

/** Joystick analógico: Y = acelerar/frenar, X = girar. */
function Joystick() {
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const pointerId = useRef<number | null>(null);

  const update = (clientX: number, clientY: number) => {
    const el = base.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    let dx = clientX - (r.left + r.width / 2);
    let dy = clientY - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > RADIUS) {
      dx = (dx / len) * RADIUS;
      dy = (dy / len) * RADIUS;
    }
    if (knob.current) knob.current.style.transform = `translate(${dx}px, ${dy}px)`;
    // Zona muerta pequeña para no derrapar sin querer.
    const dead = (v: number) => (Math.abs(v) < 0.12 ? 0 : v);
    touch.throttle = dead(-dy / RADIUS);
    touch.steer = dead(-dx / RADIUS);
    touch.active = true;
  };

  const release = () => {
    pointerId.current = null;
    touch.throttle = 0;
    touch.steer = 0;
    touch.active = false;
    if (knob.current) knob.current.style.transform = "translate(0px, 0px)";
  };

  useEffect(() => release, []);

  return (
    <div
      ref={base}
      className="pointer-events-auto relative grid size-36 touch-none place-items-center rounded-full bg-white/25 ring-2 ring-white/50 backdrop-blur"
      onPointerDown={(e) => {
        pointerId.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        update(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (pointerId.current === e.pointerId) update(e.clientX, e.clientY);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      role="application"
      aria-label="Joystick: arriba acelera, abajo frena, a los lados gira"
    >
      <span className="pointer-events-none absolute top-2 text-xs font-bold text-white/80">▲</span>
      <span className="pointer-events-none absolute bottom-2 text-xs font-bold text-white/80">▼</span>
      <div ref={knob} className="pointer-events-none size-16 rounded-full bg-white shadow-xl ring-4 ring-coral/70 transition-transform duration-75" />
    </div>
  );
}

function HoldButton({ label, onChange, className }: { label: string; onChange: (down: boolean) => void; className: string }) {
  return (
    <button
      type="button"
      className={`pointer-events-auto grid touch-none place-items-center rounded-full font-display font-bold text-white shadow-xl select-none active:scale-95 ${className}`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        onChange(true);
      }}
      onPointerUp={() => onChange(false)}
      onPointerCancel={() => onChange(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {label}
    </button>
  );
}

/** Controles en pantalla para móvil y tablet. */
export default function TouchControls() {
  const isTouch = useIsTouch();
  const phase = useGame((s) => s.phase);
  const openPanel = useGame((s) => s.openPanel);
  if (!isTouch || phase !== "playing" || openPanel) return null;

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex items-end justify-between p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      <Joystick />
      <div className="flex items-end gap-3">
        <HoldButton
          label="📯"
          className="size-14 bg-sun/90 text-xl ring-2 ring-white/40"
          onChange={(down) => {
            touch.horn = down;
          }}
        />
        <HoldButton
          label="R"
          className="size-14 bg-ink/70 text-lg ring-2 ring-white/40"
          onChange={(down) => {
            if (down) input.resetRequested = true;
          }}
        />
        <HoldButton
          label="Derrape"
          className="size-24 bg-coral/90 text-sm ring-4 ring-white/40"
          onChange={(down) => {
            touch.handbrake = down;
          }}
        />
      </div>
    </div>
  );
}
