"use client";

import Link from "next/link";
import { useState } from "react";
import { useGame } from "@/store/useGame";
import { ZONES, zoneById } from "@/lib/world";
import { interactableById } from "@/lib/zones";
import Minimap from "./Minimap";
import { useWorldMode } from "@/lib/worldMode";
import { ChatOverlay, MultiplayerButton, MultiplayerPanel, PlayerList } from "./Multiplayer";
import GameMenu, { PlayButton } from "./GameMenu";
import RaceUI from "./RaceUI";
import SkillToasts from "./SkillToasts";
import SoundToggle from "./SoundToggle";
import VehicleToggles, { EngineOffBanner, NoticeToast } from "./VehicleToggles";
import { AchievementToasts, MissionTracker } from "./Progress";
import { useIsTouch } from "./TouchControls";
import MobileHUD from "./MobileHUD";
import GearBadge from "./GearBadge";
import PedalMeter from "./PedalMeter";
import StuntPopup from "./StuntPopup";
import Intro from "./Intro";
import TourCard, { TourButton } from "./TourCard";
import RallyHUD from "./RallyHUD";
import PhotoMode, { PhotoButton } from "./PhotoMode";
import { useTour } from "@/store/useTour";
import { cv } from "@/data/cv";

/** "Pulsa E / toca para ver": botón para que también funcione en táctil. */
function InteractPrompt({ isTouch }: { isTouch: boolean }) {
  const nearby = useGame((s) => s.nearby);
  const openPanel = useGame((s) => s.openPanel);
  const setOpenPanel = useGame((s) => s.setOpenPanel);
  const item = nearby ? interactableById(nearby) : null;
  if (!item || openPanel) return null;
  return (
    <div className={`absolute inset-x-0 flex justify-center px-4 ${isTouch ? "bottom-[calc(max(10px,env(safe-area-inset-bottom))+clamp(56px,15vh,80px))]" : "bottom-28"}`}>
      <button
        type="button"
        onClick={(e) => {
          setOpenPanel(item.id);
          e.currentTarget.blur();
        }}
        className={`pointer-events-auto flex items-center gap-3 rounded-2xl bg-ink/90 text-cream shadow-2xl ring-2 ring-white/20 backdrop-blur motion-safe:animate-bounce ${isTouch ? "max-w-[44vw] px-4 py-2" : "max-w-[90vw] px-5 py-3"}`}
      >
        {isTouch ? <span aria-hidden>👆</span> : <span className="kbd">E</span>}
        <span className={`truncate font-display font-bold ${isTouch ? "text-sm" : "text-lg"}`}>
          {isTouch ? "Toca · " : "Pulsa E · "}
          {item.label.replace(/^TODO\s*·\s*/, "")}
        </span>
      </button>
    </div>
  );
}

function Speedometer() {
  const speed = useGame((s) => s.speedKmh);
  const gear = useGame((s) => s.gear);
  const parked = useGame((s) => s.parkingBrake);
  return (
    <div className="pointer-events-none flex items-center gap-3 rounded-2xl bg-white/90 px-4 py-2 text-ink shadow-lg backdrop-blur">
      {parked && (
        <span className="flex size-11 items-center justify-center rounded-full border-[3px] border-[#ff4a4a] font-display text-xl font-bold text-[#ff4a4a]" title="Freno de mano puesto (Espacio para quitarlo)" aria-label="Freno de mano puesto">
          P
        </span>
      )}
      <GearBadge gear={gear} />
      <PedalMeter />
      <p className="flex items-baseline gap-1">
        <span className="font-display text-4xl font-bold tabular-nums">{speed}</span>
        <span className="text-xs font-bold text-ink/50">km/h</span>
      </p>
    </div>
  );
}

function HealthBar() {
  const health = useGame((s) => s.health);
  const teleport = useGame((s) => s.teleport);
  const color = health > 60 ? "#22c38e" : health > 25 ? "#ffb020" : "#ff4a4a";
  return (
    <div className="pointer-events-auto flex items-center gap-2 rounded-2xl bg-white/90 px-3 py-2 text-ink shadow-lg backdrop-blur">
      <span aria-hidden className="text-lg">🔧</span>
      <div className="w-32">
        <div className="flex justify-between text-[10px] font-bold tracking-wide text-ink/60 uppercase">
          <span>Estado</span>
          <span className="tabular-nums">{health}%</span>
        </div>
        <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-ink/10" role="meter" aria-label="Estado del coche" aria-valuenow={health} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full transition-[width,background-color] duration-300" style={{ width: `${health}%`, background: color }} />
        </div>
      </div>
      {health < 100 && (
        <button
          type="button"
          onClick={(e) => {
            teleport("spawn");
            e.currentTarget.blur();
          }}
          className="rounded-lg bg-ink px-2 py-1 text-[11px] font-bold text-cream hover:bg-ink/80"
        >
          Taller
        </button>
      )}
    </div>
  );
}

function ZonePill() {
  const zoneId = useGame((s) => s.currentZone);
  const zone = zoneId ? zoneById(zoneId) : null;
  return (
    <div
      className="pointer-events-none flex items-center gap-2 rounded-full bg-white/90 px-4 py-1.5 text-sm font-bold text-ink shadow-lg backdrop-blur transition-colors"
      style={zone ? { boxShadow: `0 0 0 3px ${zone.color}` } : undefined}
    >
      <span aria-hidden>{zone ? zone.emoji : "📍"}</span>
      {zone ? zone.name : "Isla de Luis"}
    </div>
  );
}

function TeleportMenu() {
  const teleport = useGame((s) => s.teleport);
  // En pantallas pequeñas el menú se pliega tras un botón para no tapar la vista.
  const [open, setOpen] = useState(false);
  return (
    <nav aria-label="Ir a una zona" className="flex flex-col items-end gap-1.5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="rounded-full bg-white/90 px-3 py-1.5 text-xs font-bold text-ink shadow sm:hidden"
      >
        🗺️ Zonas {open ? "▴" : "▾"}
      </button>
      <div className={`${open ? "flex" : "hidden"} flex-col items-end gap-1.5 sm:flex sm:flex-row sm:flex-wrap sm:justify-end`}>
      {ZONES.map((z) => (
        <button
          key={z.id}
          type="button"
          onClick={(e) => {
            teleport(z.id);
            setOpen(false);
            e.currentTarget.blur();
          }}
          className="rounded-full bg-white/85 px-3 py-1 text-xs font-bold text-ink shadow transition hover:-translate-y-0.5 hover:bg-white"
          style={{ borderBottom: `3px solid ${z.color}` }}
        >
          {z.emoji} {z.name}
        </button>
      ))}
      <button
        type="button"
        onClick={(e) => {
          teleport("sierra");
          setOpen(false);
          e.currentTarget.blur();
        }}
        className="rounded-full bg-white/85 px-3 py-1 text-xs font-bold text-ink shadow transition hover:-translate-y-0.5 hover:bg-white"
        style={{ borderBottom: "3px solid #6d4527" }}
      >
        ⛰️ Sierra
      </button>
      <button
        type="button"
        onClick={(e) => {
          teleport("desierto");
          setOpen(false);
          e.currentTarget.blur();
        }}
        className="rounded-full bg-white/85 px-3 py-1 text-xs font-bold text-ink shadow transition hover:-translate-y-0.5 hover:bg-white"
        style={{ borderBottom: "3px solid #e0a64a" }}
      >
        🏜️ Desierto
      </button>
      </div>
    </nav>
  );
}

/** Ayuda con un control de Xbox (o compatible) conectado. */
export function GamepadHelp({ compact = false }: { compact?: boolean }) {
  const b = (t: string, color?: string) => (
    <span className="kbd" style={color ? { background: color, color: "white", borderColor: color } : undefined}>
      {t}
    </span>
  );
  return (
    <div className={`pointer-events-none rounded-2xl bg-white/90 text-ink shadow-lg backdrop-blur ${compact ? "max-w-xs p-2 text-[10px] leading-5" : "max-w-md p-3 text-xs leading-7"}`}>
      <p className="font-display font-bold">🎮 Control</p>
      <p>
        {b("RT")} acelerar · {b("LT")} frenar / reversa · stick izq. girar · stick der. cámara
      </p>
      <p>
        {b("A", "#2f9e44")} freno de mano (en el aire + stick: acrobacias) · {b("B", "#e03131")} claxon / cerrar · {b("X", "#1c7ed6")} ver info · {b("Y", "#f2a20c")} vista interior
      </p>
      <p>
        {b("LB")}/{b("RB")} bajar / subir marcha · {b("View")} enderezar · {b("☰")} limpiaparabrisas · {b("R3")} centrar cámara · {b("L3")} intermitentes
      </p>
      <p>
        Cruceta: {b("↑")} luces · {b("↓")} 2H/4H/4L · {b("←")}/{b("→")} direccionales
      </p>
    </div>
  );
}

export function ControlsHelp({ visible }: { visible: boolean }) {
  // Durante el recorrido guiado nadie conduce: se oculta para no tapar la tarjeta de la parada.
  const touring = useTour((s) => s.active);
  const gamepad = useGame((s) => s.gamepad);
  if (!visible || touring) return null;
  if (gamepad) return <GamepadHelp />;
  return (
    <div className="pointer-events-none max-w-md rounded-2xl bg-white/90 p-3 text-xs leading-7 text-ink shadow-lg backdrop-blur">
      <p>
        <span className="kbd">W</span> <span className="kbd">S</span> acelerar / frenar (mantén para más) · <span className="kbd">A</span> <span className="kbd">D</span> girar ·{" "}
        <span className="kbd">Espacio</span> freno de mano (pone / quita) · en el aire <span className="kbd">Espacio</span>+<span className="kbd">A</span>/<span className="kbd">D</span> giro, +<span className="kbd">W</span>/<span className="kbd">S</span> mortal
      </p>
      <p>
        <span className="kbd">E</span> ver info · <span className="kbd">R</span> enderezar · <span className="kbd">H</span> ocultar ayuda
      </p>
      <p>
        🖱️ Arrastra: cámara · Rueda: zoom · <span className="kbd">C</span> centrar · <span className="kbd">B</span> claxon · <span className="kbd">M</span> sonido
      </p>
      <p>
        <span className="kbd">I</span> motor · <span className="kbd">L</span> luces · <span className="kbd">Z</span> <span className="kbd">X</span> direccionales · <span className="kbd">Q</span> intermitentes · <span className="kbd">V</span> vista interior · <span className="kbd">G</span> 2H/4H/4L · <span className="kbd">K</span> caja auto/estándar · <span className="kbd">Shift</span>/<span className="kbd">F</span> subir/bajar marcha · <span className="kbd">N</span> día / noche · <span className="kbd">U</span> luz inferior · <span className="kbd">T</span> lluvia · <span className="kbd">O</span> limpiaparabrisas
      </p>
    </div>
  );
}

export default function HUD({ helpVisible }: { helpVisible: boolean }) {
  const phase = useGame((s) => s.phase);
  const upsideDown = useGame((s) => s.upsideDown);
  const destroyed = useGame((s) => s.destroyed);
  const isTouch = useIsTouch();
  const intro = useGame((s) => s.intro);
  const photoMode = useGame((s) => s.photoMode);
  const arena = useWorldMode((s) => s.arena);
  if (phase !== "playing") return null;
  // Durante la intro de cámara solo se ve el título.
  if (intro === "playing") return <Intro />;
  if (photoMode) return <PhotoMode isTouch={isTouch} />;

  // Mensajes comunes a escritorio y móvil.
  const overlays = (
    <>
      {!arena && <InteractPrompt isTouch={isTouch} />}
      <SkillToasts />
      <AchievementToasts compact={isTouch} />
      <StuntPopup />
      {!arena && <TourCard compact={isTouch} />}
      {!arena && <RallyHUD compact={isTouch} />}
      <Intro />
      <EngineOffBanner />
      <NoticeToast />
      <ChatOverlay touch={isTouch} />
      <PlayerList touch={isTouch} />
      <RaceUI compact={isTouch} />
      <GameMenu />
      <MultiplayerPanel />
      {destroyed && (
        <div className="absolute inset-x-0 top-1/3 flex justify-center">
          <p className="rounded-2xl bg-ink/90 px-6 py-4 text-center font-display text-2xl font-bold text-cream shadow-xl">
            💥 ¡Coche destruido!
            <span className="mt-1 block font-sans text-sm font-semibold text-cream/70">Reapareces reparado en unos segundos…</span>
          </p>
        </div>
      )}
      {upsideDown && !destroyed && (
        <div className="absolute inset-x-0 top-1/3 flex justify-center">
          <p className="rounded-2xl bg-ink/85 px-5 py-3 font-display text-lg font-bold text-cream shadow-xl motion-safe:animate-pulse">
            ¿Volcaste? {isTouch ? "Toca" : "Pulsa"} <span className="kbd">R</span> para enderezar
          </p>
        </div>
      )}
    </>
  );

  if (isTouch) {
    return (
      <div className="pointer-events-none absolute inset-0 z-20">
        <MobileHUD zonePill={arena ? null : <ZonePill />} arena={arena} />
        {overlays}
      </div>
    );
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-20 p-4 pt-[max(1rem,env(safe-area-inset-top))]">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col items-start gap-3">
          <div className="pointer-events-auto flex items-center gap-2">
            <Link href="/" className="rounded-full bg-ink/80 px-3 py-1.5 text-sm font-bold text-cream shadow-lg backdrop-blur hover:bg-ink">
              ← Salir
            </Link>
            {!arena && <ZonePill />}
            <SoundToggle />
            <PhotoButton className="size-9 text-base" />
            <VehicleToggles />
            <PlayButton />
            {!arena && <TourButton />}
            <MultiplayerButton />
          </div>
          <div className="hidden sm:block">
            <Minimap />
          </div>
          {!arena && <MissionTracker />}
        </div>
        <div className="pointer-events-auto flex max-w-[60vw] flex-col items-end gap-2">
          <Link href="/cv" className="rounded-full bg-coral px-3 py-1.5 text-sm font-bold whitespace-nowrap text-white shadow-lg">
            CV clásico
          </Link>
          {cv.profile.cvPdf && (
            <a href={cv.profile.cvPdf} download className="rounded-full bg-white/90 px-3 py-1.5 text-sm font-bold whitespace-nowrap text-ink shadow-lg hover:bg-white" title="Descargar mi CV en PDF">
              📄 Descargar CV
            </a>
          )}
          {!arena && <TeleportMenu />}
        </div>
      </div>

      {overlays}

      <div className="absolute inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] flex items-end justify-between gap-4">
        <ControlsHelp visible={helpVisible} />
        <div className="flex items-end gap-2">
          <HealthBar />
          <Speedometer />
        </div>
      </div>
    </div>
  );
}
