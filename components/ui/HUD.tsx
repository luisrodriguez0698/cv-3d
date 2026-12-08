"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { setHelp, useHelpPanel } from "@/lib/helpPanel";
import { useGame } from "@/store/useGame";
import { ZONES, zoneById } from "@/lib/world";
import { interactableById } from "@/lib/zones";
import Minimap from "./Minimap";
import { useWorldMode } from "@/lib/worldMode";
import { ChatOverlay, MultiplayerButton, MultiplayerPanel, PlayerList } from "./Multiplayer";
import GameMenu, { PlayButton } from "./GameMenu";
import { FpsMeter } from "./Settings";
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
import TourCard from "./TourCard";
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

/** Cierra un menú desplegable al hacer clic fuera o pulsar Escape. */
function useDropdown() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.code === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", down);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  return { open, setOpen, ref };
}

const chip = "pointer-events-auto flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-bold shadow-lg backdrop-blur transition hover:-translate-y-0.5";

/** Luces, motor, clima, caja y tracción: plegados en un solo botón. */
function VehicleDock() {
  const { open, setOpen, ref } = useDropdown();
  const driveMode = useGame((s) => s.driveMode);
  const transmission = useGame((s) => s.transmission);
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={(e) => { setOpen(!open); e.currentTarget.blur(); }} aria-expanded={open} className={`${chip} ${open ? "bg-ink text-cream" : "bg-white/90 text-ink"}`} title="Motor, luces, clima, caja y tracción">
        🚙 <span>Vehículo</span>
        <span className={`rounded-md px-1 text-[10px] ${open ? "bg-white/15" : "bg-ink/10"}`}>
          {transmission === "auto" ? "AT" : "MT"} · {driveMode}
        </span>
        <span className="text-xs opacity-60">{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div className="pointer-events-auto absolute top-full left-0 z-30 mt-2 w-max rounded-2xl bg-white/95 p-3 text-ink shadow-2xl ring-1 ring-ink/10 backdrop-blur">
          <p className="mb-2 text-[11px] font-bold tracking-wider text-ink/50 uppercase">Vehículo y clima</p>
          <div className="grid grid-cols-5 gap-2">
            <VehicleToggles />
          </div>
          <p className="mt-2 text-[11px] text-ink/50">Pasa el cursor sobre cada botón para ver su tecla.</p>
        </div>
      )}
    </div>
  );
}

const PLACES = [...ZONES.map((z) => ({ id: z.id as string, label: `${z.emoji} ${z.name}`, color: z.color })), { id: "sierra", label: "⛰️ Sierra", color: "#6d4527" }, { id: "desierto", label: "🏜️ Desierto", color: "#e0a64a" }];

/** Ir a una zona: lista desplegable para no llenar la pantalla de botones. */
function TeleportMenu() {
  const teleport = useGame((s) => s.teleport);
  const { open, setOpen, ref } = useDropdown();
  return (
    <nav ref={ref} aria-label="Ir a una zona" className="relative">
      <button type="button" onClick={(e) => { setOpen(!open); e.currentTarget.blur(); }} aria-expanded={open} className={`${chip} ${open ? "bg-ink text-cream" : "bg-white/90 text-ink"}`}>
        🗺️ Ir a… <span className="text-xs opacity-60">{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div className="absolute top-full right-0 z-30 mt-2 flex w-48 flex-col gap-1 rounded-2xl bg-white/95 p-2 shadow-2xl ring-1 ring-ink/10 backdrop-blur">
          {PLACES.map((z) => (
            <button
              key={z.id}
              type="button"
              onClick={(e) => {
                teleport(z.id as Parameters<typeof teleport>[0]);
                setOpen(false);
                e.currentTarget.blur();
              }}
              className="rounded-xl px-3 py-1.5 text-left text-sm font-bold text-ink transition hover:bg-ink/5"
              style={{ borderLeft: `4px solid ${z.color}` }}
            >
              {z.label}
            </button>
          ))}
        </div>
      )}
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

const K = ({ children }: { children: React.ReactNode }) => <span className="kbd">{children}</span>;

function HelpGroup({ title, rows }: { title: string; rows: [React.ReactNode, string][] }) {
  return (
    <div>
      <p className="mb-1 text-[10px] font-bold tracking-wider text-ink/45 uppercase">{title}</p>
      <ul className="space-y-0.5">
        {rows.map(([keys, what], i) => (
          <li key={i} className="flex items-center justify-between gap-3">
            <span className="text-ink/75">{what}</span>
            <span className="flex shrink-0 gap-0.5">{keys}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Ayuda de controles: tarjeta por grupos que se pliega a un botón (tecla H). */
export function ControlsHelp() {
  // Durante el recorrido guiado nadie conduce: se oculta para no tapar la tarjeta de la parada.
  const touring = useTour((s) => s.active);
  const gamepad = useGame((s) => s.gamepad);
  const open = useHelpPanel((s) => s.open);
  if (touring) return null;
  if (!open) {
    return (
      <button type="button" onClick={(e) => { setHelp(true); e.currentTarget.blur(); }} className={`${chip} bg-white/90 text-ink`} title="Ver controles (H)">
        {gamepad ? "🎮" : "⌨️"} Controles <K>H</K>
      </button>
    );
  }
  return (
    <div className="pointer-events-auto relative rounded-2xl bg-white/92 p-3 pr-4 text-xs text-ink shadow-lg backdrop-blur">
      <button type="button" onClick={(e) => { setHelp(false); e.currentTarget.blur(); }} className="absolute top-2 right-2 grid size-6 place-items-center rounded-full bg-ink/5 text-[11px] font-bold hover:bg-ink/10" aria-label="Ocultar controles (H)" title="Ocultar (H)">
        ✕
      </button>
      {gamepad ? (
        <div className="[&>div]:p-0 [&>div]:shadow-none">
          <GamepadHelp />
        </div>
      ) : (
        <>
          <p className="mb-2 font-display text-sm font-bold">⌨️ Controles</p>
          <div className="grid w-[min(560px,46vw)] grid-cols-3 gap-x-5 gap-y-2">
            <HelpGroup
              title="Manejo"
              rows={[
                [<><K>W</K><K>S</K></>, "Acelerar / frenar"],
                [<><K>A</K><K>D</K></>, "Girar"],
                [<K>Espacio</K>, "Freno de mano"],
                [<K>R</K>, "Enderezar"],
                [<K>B</K>, "Claxon"],
                [<><K>Espacio</K><K>A</K></>, "Giro en el aire"],
              ]}
            />
            <HelpGroup
              title="Vehículo"
              rows={[
                [<K>I</K>, "Motor"],
                [<K>L</K>, "Luces"],
                [<><K>Z</K><K>X</K></>, "Direccionales"],
                [<K>Q</K>, "Intermitentes"],
                [<K>G</K>, "2H / 4H / 4L"],
                [<K>K</K>, "Caja auto / estándar"],
                [<><K>Shift</K><K>F</K></>, "Subir / bajar marcha"],
              ]}
            />
            <HelpGroup
              title="Cámara y mundo"
              rows={[
                [<K>🖱️</K>, "Arrastra: cámara"],
                [<K>C</K>, "Centrar cámara"],
                [<K>V</K>, "Vista interior"],
                [<K>E</K>, "Ver info"],
                [<K>N</K>, "Día / noche"],
                [<K>T</K>, "Lluvia"],
                [<><K>U</K><K>O</K></>, "Luz inferior · limpia"],
                [<K>M</K>, "Sonido"],
              ]}
            />
          </div>
        </>
      )}
    </div>
  );
}

export default function HUD() {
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
      <FpsMeter />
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
            <Link href="/" className={`${chip} bg-ink/80 text-cream hover:bg-ink`} title="Salir del juego">
              ←
            </Link>
            {!arena && <ZonePill />}
            <span className="mx-0.5 h-6 w-px bg-white/40" aria-hidden />
            <PlayButton className="h-9" />
            <MultiplayerButton />
            <span className="mx-0.5 h-6 w-px bg-white/40" aria-hidden />
            <VehicleDock />
            <SoundToggle />
            <PhotoButton className="size-9 text-base" />
          </div>
          <div className="hidden sm:block">
            <Minimap />
          </div>
          {!arena && <MissionTracker />}
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          <Link href="/cv" className={`${chip} bg-coral whitespace-nowrap text-white`}>
            CV clásico
          </Link>
          {cv.profile.cvPdf && (
            <a href={cv.profile.cvPdf} download className={`${chip} bg-white/90 whitespace-nowrap text-ink hover:bg-white`} title="Descargar mi CV en PDF">
              📄 PDF
            </a>
          )}
          {!arena && <TeleportMenu />}
        </div>
      </div>

      {overlays}

      <div className="absolute inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] flex items-end justify-between gap-4">
        <ControlsHelp />
        <div className="flex items-end gap-2">
          <HealthBar />
          <Speedometer />
        </div>
      </div>
    </div>
  );
}
