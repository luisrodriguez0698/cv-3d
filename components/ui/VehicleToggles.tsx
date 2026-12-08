"use client";

import { useGame } from "@/store/useGame";
import { UNDERGLOW_COLORS, cycleDriveMode, cycleWipers, cycleTimeOfDay, cycleUnderglow, toggleEngine, toggleHazards, toggleLights, toggleRain, toggleTransmission } from "@/lib/vehicle";
import { TIME_LABEL } from "@/lib/environment";

/** Botones de motor y luces (también teclas I y L). */
export default function VehicleToggles() {
  const engineOn = useGame((s) => s.engineOn);
  const lightsOn = useGame((s) => s.lightsOn);
  const hazards = useGame((s) => s.hazards);
  const timeOfDay = useGame((s) => s.timeOfDay);
  const underglow = useGame((s) => s.underglow);
  const raining = useGame((s) => s.raining);
  const transmission = useGame((s) => s.transmission);
  const driveMode = useGame((s) => s.driveMode);
  const wipers = useGame((s) => s.wipers);
  const ugColor = UNDERGLOW_COLORS[underglow] ?? null;
  const nextTime = TIME_LABEL[((timeOfDay + 1) % 3) as 0 | 1 | 2];
  const base = "pointer-events-auto grid size-9 place-items-center rounded-full text-base shadow-lg backdrop-blur transition-colors";
  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          toggleEngine();
          e.currentTarget.blur();
        }}
        aria-pressed={engineOn}
        aria-label={engineOn ? "Apagar motor (I)" : "Encender motor (I)"}
        title={engineOn ? "Apagar motor (I)" : "Encender motor (I)"}
        className={`${base} ${engineOn ? "bg-mint text-white" : "bg-white/90"}`}
      >
        🔑
      </button>
      <button
        type="button"
        onClick={(e) => {
          toggleLights();
          e.currentTarget.blur();
        }}
        aria-pressed={lightsOn}
        aria-label={lightsOn ? "Apagar luces (L)" : "Encender luces (L)"}
        title={lightsOn ? "Apagar luces (L)" : "Encender luces (L)"}
        className={`${base} ${lightsOn ? "bg-sun text-white" : "bg-white/90"}`}
      >
        💡
      </button>
      <button
        type="button"
        onClick={(e) => {
          toggleHazards();
          e.currentTarget.blur();
        }}
        aria-pressed={hazards}
        aria-label={hazards ? "Apagar intermitentes (Q)" : "Encender intermitentes (Q)"}
        title={hazards ? "Apagar intermitentes (Q)" : "Intermitentes de emergencia (Q)"}
        className={`${base} ${hazards ? "bg-[#ff9a1f] text-white motion-safe:animate-pulse" : "bg-white/90"}`}
      >
        ⚠️
      </button>
      <button
        type="button"
        onClick={(e) => {
          cycleUnderglow();
          e.currentTarget.blur();
        }}
        aria-label="Cambiar luz bajo el coche (U)"
        title="Luz bajo el coche: cambiar color / apagar (U)"
        className={`${base} bg-white/90`}
        style={ugColor ? { boxShadow: `0 0 0 3px ${ugColor}, 0 0 16px ${ugColor}` } : undefined}
      >
        🌈
      </button>
      <button
        type="button"
        onClick={(e) => {
          cycleTimeOfDay();
          e.currentTarget.blur();
        }}
        aria-label={`Cambiar a ${nextTime.label.toLowerCase()} (N)`}
        title={`${TIME_LABEL[timeOfDay].label} · cambiar a ${nextTime.label.toLowerCase()} (N)`}
        className={`${base} ${timeOfDay === 2 ? "bg-ink text-white ring-1 ring-white/30" : "bg-white/90"}`}
      >
        {TIME_LABEL[timeOfDay].icon}
      </button>
      <button
        type="button"
        onClick={(e) => {
          toggleRain();
          e.currentTarget.blur();
        }}
        aria-pressed={raining}
        aria-label={raining ? "Quitar lluvia (T)" : "Hacer llover (T)"}
        title={raining ? "Quitar lluvia (T)" : "Hacer llover (T)"}
        className={`${base} ${raining ? "bg-sky text-white" : "bg-white/90"}`}
      >
        {raining ? "⛈️" : "☔"}
      </button>
      <button
        type="button"
        onClick={(e) => {
          cycleWipers();
          e.currentTarget.blur();
        }}
        aria-label={`Limpiaparabrisas: ${["apagado", "lento", "rápido"][wipers]} · cambiar (O)`}
        title={`Limpiaparabrisas: ${["apagado", "lento", "rápido"][wipers]} · cambiar (O)`}
        className={`${base} relative ${wipers ? "bg-sky text-white" : "bg-white/90 text-ink"}`}
      >
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <path d="M3 18a9 9 0 0 1 18 0" opacity=".45" />
          <path d="M12 18 6 9" className={wipers ? "origin-[12px_18px] motion-safe:animate-[wipe_1.2s_ease-in-out_infinite]" : ""} />
        </svg>
        {wipers === 2 && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-ink px-1 text-[8px] font-bold text-white">2</span>}
      </button>
      <button
        type="button"
        onClick={(e) => {
          toggleTransmission();
          e.currentTarget.blur();
        }}
        aria-label={transmission === "auto" ? "Caja automática · cambiar a estándar (K)" : "Caja estándar · cambiar a automática (K)"}
        title={transmission === "auto" ? "Caja automática · cambiar a estándar (K)" : "Caja estándar (Shift sube, F baja) · cambiar a automática (K)"}
        className={`${base} font-display text-[11px] font-bold ${transmission === "manual" ? "bg-ink text-cream ring-1 ring-white/30" : "bg-white/90 text-ink"}`}
      >
        {transmission === "auto" ? "AT" : "MT"}
      </button>
      <button
        type="button"
        onClick={(e) => {
          cycleDriveMode();
          e.currentTarget.blur();
        }}
        aria-label={`Tracción ${driveMode} · cambiar (G)`}
        title={`Tracción ${driveMode} · 2H / 4H / 4L (G)`}
        className={`${base} font-display text-[11px] font-bold ${driveMode === "2H" ? "bg-white/90 text-ink" : driveMode === "4H" ? "bg-[#ffb020] text-ink" : "bg-coral text-white"}`}
      >
        {driveMode}
      </button>
    </>
  );
}

/** Aviso corto en pantalla (modo de tracción, caja, atascos…). */
export function NoticeToast() {
  const notice = useGame((s) => s.notice);
  if (!notice) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[22%] flex justify-center px-4">
      <p key={notice.id} className="rounded-2xl bg-ink/85 px-4 py-2 text-center font-display text-base font-bold text-cream shadow-xl">
        {notice.text}
      </p>
    </div>
  );
}

/** Aviso cuando el motor está apagado. */
export function EngineOffBanner() {
  const engineOn = useGame((s) => s.engineOn);
  const phase = useGame((s) => s.phase);
  const openPanel = useGame((s) => s.openPanel);
  if (engineOn || phase !== "playing" || openPanel) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-1/4 flex justify-center px-4">
      <p className="pointer-events-auto flex items-center gap-3 rounded-2xl bg-ink/85 px-5 py-3 font-display text-lg font-bold text-cream shadow-xl">
        🔑 Motor apagado ·
        <button type="button" onClick={toggleEngine} className="rounded-lg bg-mint px-3 py-1 text-base text-white">
          Arrancar (I)
        </button>
      </p>
    </div>
  );
}
