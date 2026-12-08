"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import gsap from "gsap";
import { useGame } from "@/store/useGame";
import { MISSION, useProgress } from "@/store/useProgress";
import { TOKEN_COUNT } from "@/lib/tokens";
import { ZONES, zoneById } from "@/lib/world";
import Minimap from "./Minimap";
import GearBadge from "./GearBadge";
import PedalMeter from "./PedalMeter";
import SoundToggle from "./SoundToggle";
import VehicleToggles from "./VehicleToggles";
import { MissionTracker } from "./Progress";
import { TourButton } from "./TourCard";
import { RallyButton } from "./RallyHUD";
import { PhotoButton } from "./PhotoMode";
import { cv } from "@/data/cv";
import { MultiplayerButton, PlayerListButton } from "./Multiplayer";
import { PlayButton } from "./GameMenu";
import RepairButton from "./RepairButton";
import { useNoHealth } from "@/lib/race";
import { useMP } from "@/lib/multiplayer";

const MENU_ID = "menu";

/** Velocímetro grande abajo al centro, con el estado del coche debajo (como en los juegos de carreras). */
function MobileSpeedo() {
  const speed = useGame((s) => s.speedKmh);
  const gear = useGame((s) => s.gear);
  const health = useGame((s) => s.health);
  const noHealth = useNoHealth();
  const color = health > 60 ? "#22c38e" : health > 25 ? "#ffb020" : "#ff4a4a";
  return (
    <div className="pointer-events-none flex flex-col items-center rounded-2xl bg-ink/55 px-4 pt-1 pb-2 text-cream backdrop-blur" aria-live="off">
      <p className="flex items-center gap-2">
        <GearBadge gear={gear} dark />
        <PedalMeter dark />
        <span className="font-display text-[clamp(22px,7.5vh,40px)] leading-none font-bold tabular-nums">{speed}</span>
        <span className="text-[10px] font-bold text-cream/70">KM/H</span>
      </p>
      <div className={`mt-1 flex items-center gap-2 ${noHealth ? "hidden" : ""}`}>
        <div className="h-1.5 w-[clamp(80px,22vh,130px)] overflow-hidden rounded-full bg-white/20" role="meter" aria-label="Estado del coche" aria-valuenow={health} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${health}%`, background: color }} />
        </div>
        <RepairButton dark className="px-2.5 py-1.5" />
      </div>
    </div>
  );
}

/** Chip de misión: siguiente objetivo y contadores. */
function MissionChip() {
  const visited = useProgress((s) => s.visited);
  const tokens = useProgress((s) => s.tokens.length);
  const next = MISSION.find((m) => !visited.includes(m.zone));
  const done = visited.filter((z) => MISSION.some((m) => m.zone === z)).length;
  return (
    <div className="pointer-events-none flex items-center gap-2 rounded-full bg-ink/60 px-3 py-1 text-[11px] font-bold text-cream backdrop-blur">
      <span>
        🎯 {done}/{MISSION.length}
      </span>
      {next && <span className="max-w-[28vw] truncate" style={{ color: zoneById(next.zone).color }}>➜ {zoneById(next.zone).name}</span>}
      <span>
        💾 {tokens}/{TOKEN_COUNT}
      </span>
    </div>
  );
}

/** Menú lateral con todo lo que no cabe en pantalla. Mientras está abierto el coche se detiene. */
function MobileMenu() {
  const open = useGame((s) => s.openPanel === MENU_ID);
  const setOpenPanel = useGame((s) => s.setOpenPanel);
  const teleport = useGame((s) => s.teleport);
  const sheet = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && sheet.current) gsap.fromTo(sheet.current, { xPercent: 100 }, { xPercent: 0, duration: 0.35, ease: "power3.out" });
  }, [open]);

  if (!open) return null;
  const close = () => setOpenPanel(null);

  return (
    <div className="pointer-events-auto absolute inset-0 z-40 flex justify-end">
      <div className="absolute inset-0 bg-ink/40" onClick={close} aria-hidden />
      <div ref={sheet} role="dialog" aria-modal="true" aria-label="Menú" className="relative h-full w-[min(380px,62vw)] overflow-y-auto bg-white p-4 pr-[max(16px,env(safe-area-inset-right))] text-ink shadow-2xl">
        <div className="flex items-center justify-between">
          <p className="font-display text-xl font-bold">Menú</p>
          <button type="button" onClick={close} className="rounded-full bg-ink/5 px-3 py-1.5 text-sm font-bold" aria-label="Cerrar menú">
            ✕
          </button>
        </div>

        <div className="grid gap-2">
          <TourButton className="w-full justify-center py-2.5 text-base" onStart={close} />
          <RallyButton className="w-full justify-center py-2.5 text-base" onStart={close} />
          <div onClickCapture={close}>
            <MultiplayerButton className="w-full justify-center py-2.5 text-base" />
          </div>
        </div>

        <p className="mt-4 mb-2 text-[11px] font-bold tracking-wider text-ink/50 uppercase">Coche y ambiente</p>
        <div className="flex flex-wrap gap-2 [&_button]:ring-1 [&_button]:ring-ink/10">
          <SoundToggle />
          <PhotoButton className="size-10" onStart={close} />
          <VehicleToggles />
        </div>

        <p className="mt-4 mb-2 text-[11px] font-bold tracking-wider text-ink/50 uppercase">Ir a una zona</p>
        <div className="grid grid-cols-2 gap-2">
          {ZONES.map((z) => (
            <button
              key={z.id}
              type="button"
              onClick={() => {
                teleport(z.id);
                close();
              }}
              className="rounded-xl px-3 py-2 text-left text-sm font-bold ring-1 ring-ink/10"
              style={{ borderLeft: `4px solid ${z.color}` }}
            >
              {z.emoji} {z.name}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              teleport("sierra");
              close();
            }}
            className="rounded-xl px-3 py-2 text-left text-sm font-bold ring-1 ring-ink/10"
            style={{ borderLeft: "4px solid #6d4527" }}
          >
            ⛰️ Sierra
          </button>
          <button
            type="button"
            onClick={() => {
              teleport("desierto");
              close();
            }}
            className="rounded-xl px-3 py-2 text-left text-sm font-bold ring-1 ring-ink/10"
            style={{ borderLeft: "4px solid #e0a64a" }}
          >
            🏜️ Desierto
          </button>
        </div>

        <p className="mt-4 mb-2 text-[11px] font-bold tracking-wider text-ink/50 uppercase">Progreso</p>
        <div className="[&>div]:w-full [&>div]:shadow-none [&>div]:ring-1 [&>div]:ring-ink/10">
          <MissionTracker />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <Link href="/cv" className="rounded-xl bg-coral px-3 py-2.5 text-center text-sm font-bold text-white">
            CV clásico
          </Link>
          <Link href="/" className="rounded-xl bg-ink px-3 py-2.5 text-center text-sm font-bold text-cream">
            ← Salir
          </Link>
          {cv.profile.cvPdf && (
            <a href={cv.profile.cvPdf} download className="col-span-2 rounded-xl bg-white px-3 py-2.5 text-center text-sm font-bold text-ink ring-1 ring-ink/10">
              📄 Descargar CV en PDF
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

/** Código de la sala (si estás en línea): abre el panel de la sala. */
function MobileRoomChip() {
  const online = useMP((s) => s.status === "online");
  if (!online) return null;
  return (
    <div className="flex items-center gap-1.5">
      <MultiplayerButton className="pointer-events-auto origin-top scale-90" />
      <PlayerListButton />
    </div>
  );
}

/** Interfaz para móvil en horizontal. Los mensajes comunes (avisos, prompts) los pone el HUD. */
export default function MobileHUD({ zonePill, arena = false }: { zonePill: React.ReactNode; arena?: boolean }) {
  const setOpenPanel = useGame((s) => s.setOpenPanel);
  return (
    <>
      {/* Barra superior */}
      <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 px-[max(12px,env(safe-area-inset-left))] pt-[max(8px,env(safe-area-inset-top))]">
        <div className="pointer-events-auto flex items-center gap-2">
          <Link href="/" aria-label="Salir" className="grid size-9 place-items-center rounded-full bg-ink/70 text-sm font-bold text-cream shadow-lg backdrop-blur">
            ←
          </Link>
          <div className="origin-left scale-90">{zonePill}</div>
        </div>
        {!arena && <MissionChip />}
        <MobileRoomChip />
        <PlayButton className="pointer-events-auto" />
        <button
          type="button"
          onClick={() => setOpenPanel(MENU_ID)}
          aria-label="Abrir menú"
          className="pointer-events-auto grid size-10 place-items-center rounded-full bg-white/90 text-lg font-bold text-ink shadow-lg"
          style={{ marginRight: "max(0px, env(safe-area-inset-right))" }}
        >
          ☰
        </button>
      </div>

      {/* Minimapa pequeño */}
      <div className="pointer-events-auto absolute top-[max(52px,calc(env(safe-area-inset-top)+44px))] left-[max(12px,env(safe-area-inset-left))] origin-top-left scale-[0.92]">
        <Minimap size={96} />
      </div>

      {/* Velocímetro centrado abajo */}
      <div className="absolute inset-x-0 bottom-[max(10px,env(safe-area-inset-bottom))] flex justify-center">
        <MobileSpeedo />
      </div>

      <MobileMenu />
    </>
  );
}
