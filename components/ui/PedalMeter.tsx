"use client";

import { useEffect, useRef } from "react";
import { input } from "@/lib/input";

/**
 * Barritas de acelerador y freno: muestran cuánto se pisa (teclado mantenido, gatillos del control
 * o la altura del dedo en el pedal táctil). Se actualizan por fotograma sin re-renderizar React.
 */
export default function PedalMeter({ dark = false }: { dark?: boolean }) {
  const gas = useRef<HTMLSpanElement>(null);
  const brake = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const t = input.throttle;
      if (gas.current) gas.current.style.height = `${Math.max(0, t) * 100}%`;
      if (brake.current) brake.current.style.height = `${Math.max(0, -t) * 100}%`;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  const track = `relative w-1.5 overflow-hidden rounded-full ${dark ? "bg-white/20" : "bg-ink/10"}`;
  return (
    <span className="flex h-9 items-end gap-0.5" aria-hidden title="Freno / acelerador">
      <span className={`${track} h-full`}>
        <span ref={brake} className="absolute inset-x-0 bottom-0 rounded-full bg-[#ff4a4a]" style={{ height: 0 }} />
      </span>
      <span className={`${track} h-full`}>
        <span ref={gas} className="absolute inset-x-0 bottom-0 rounded-full bg-[#22c38e]" style={{ height: 0 }} />
      </span>
    </span>
  );
}
