"use client";

import { routeState } from "@/lib/route";
import { useEffect, useRef } from "react";
import { carState } from "@/lib/carState";
import { ISLAND_RADIUS, LOOKOUT, PLAZA_RADIUS, RADIAL_ROADS, RING_RADIUS, RIVER, SIERRA, SIERRA_ROAD, SIERRA_TRAIL, SUMMIT, TRAIL, ZONES, DESERT, DESERT_ROAD, MESAS, OASIS } from "@/lib/world";
import { useGame } from "@/store/useGame";
import { MISSION, useProgress } from "@/store/useProgress";
import { remote, useMP } from "@/lib/multiplayer";
import { useWorldMode } from "@/lib/worldMode";
import { TRACKS, useRace } from "@/lib/race";

const DEFAULT_SIZE = 168;
const WORLD = ISLAND_RADIUS + 12;
/** Centro del minimapa: la isla, o desplazado hacia la sierra cuando el coche está allí. */
const view = { x: 0, z: 0 };
const SIERRA_VIEW = [SIERRA.center[0] * 0.55, SIERRA.center[1] * 0.55] as const;
const DESERT_VIEW = [DESERT.center[0] * 0.55, DESERT.center[1] * 0.55] as const;

/** Minimapa: el de la isla o, en el mundo de carreras, el trazado de la pista. */
export default function Minimap({ size = DEFAULT_SIZE }: { size?: number }) {
  const arena = useWorldMode((s) => s.arena);
  return arena ? <ArenaMinimap size={size} /> : <IslandMinimap size={size} />;
}

/** Pista actual (norte arriba): trazado, meta, siguiente checkpoint y pilotos. */
function ArenaMinimap({ size }: { size: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const trackId = useRace((s) => s.config.track);
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const dpr = Math.min(window.devicePixelRatio, 2);
    c.width = size * dpr;
    c.height = size * dpr;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    const track = TRACKS[trackId];
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of track.path) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const k = (size * 0.4) / Math.max(1, Math.hypot(maxX - minX, maxZ - minZ) / 2);
    const X = (x: number) => size / 2 + (x - cx) * k;
    const Y = (z: number) => size / 2 + (z - cz) * k;
    const bg = track.biome === "canon" ? "#e3b37a" : track.biome === "montana" ? "#9fb3a8" : track.biome === "glaciar" ? "#cfe6f5" : "#5f9e4a";
    let raf = 0;
    let last = 0;
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      if (t - last < 66) return;
      last = t;
      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const [color, w] of [["#ffffff", 6], ["#3d3846", 3.5]] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = w;
        ctx.beginPath();
        track.path.forEach(([x, z], i) => (i ? ctx.lineTo(X(x), Y(z)) : ctx.moveTo(X(x), Y(z))));
        ctx.closePath();
        ctx.stroke();
      }
      // Meta y siguiente checkpoint.
      const [fx0, fz0] = track.start.position;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(X(fx0) - 4, Y(fz0) - 4, 8, 8);
      ctx.fillStyle = "#1a1624";
      ctx.fillRect(X(fx0) - 4, Y(fz0) - 4, 4, 4);
      ctx.fillRect(X(fx0), Y(fz0), 4, 4);
      const rs = useRace.getState();
      const cp = rs.stage === "running" ? track.checkpoints[rs.next] : undefined;
      if (cp) {
        ctx.strokeStyle = "#ffd84d";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(X(cp[0]), Y(cp[1]), 5 + Math.sin(t / 150), 0, Math.PI * 2);
        ctx.stroke();
      }
      for (const pl of useMP.getState().players) {
        const lastS = remote.get(pl.id)?.at(-1);
        if (!lastS) continue;
        ctx.fillStyle = pl.color;
        ctx.beginPath();
        ctx.arc(X(lastS.d[0]!), Y(lastS.d[2]!), 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#1a1624";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      const px = X(carState.position.x);
      const py = Y(carState.position.z);
      const fx = Math.sin(carState.yaw);
      const fz = Math.cos(carState.yaw);
      ctx.fillStyle = "#ff3b3b";
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px + fx * 7, py + fz * 7);
      ctx.lineTo(px - fx * 4 + fz * 4, py - fz * 4 - fx * 4);
      ctx.lineTo(px - fx * 4 - fz * 4, py - fz * 4 + fx * 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [size, trackId]);
  return (
    <div className="pointer-events-auto rounded-full bg-white/90 p-1.5 shadow-lg backdrop-blur">
      <canvas ref={canvas} style={{ width: size, height: size }} className="block rounded-full" role="img" aria-label="Mapa de la pista" />
    </div>
  );
}

/** Minimapa (norte arriba): zonas, carreteras y el coche. Clic en una zona para ir. */
function IslandMinimap({ size = DEFAULT_SIZE }: { size?: number }) {
  const SIZE = size;
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const dpr = Math.min(window.devicePixelRatio, 2);
    c.width = SIZE * dpr;
    c.height = SIZE * dpr;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    const k = SIZE / 2 / WORLD;
    const X = (x: number) => SIZE / 2 + (x - view.x) * k;
    const Y = (z: number) => SIZE / 2 + (z - view.z) * k;

    let raf = 0;
    let last = 0;
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      if (t - last < 66) return; // ~15 fps es suficiente
      last = t;
      ctx.clearRect(0, 0, SIZE, SIZE);
      // Se desplaza suavemente hacia la sierra si el coche anda por allí.
      const inSierra = Math.hypot(carState.position.x - SIERRA.center[0], carState.position.z - SIERRA.center[1]) < SIERRA.radius + 20 && Math.hypot(carState.position.x, carState.position.z) > RING_RADIUS + 25;
      const inDesertView = Math.hypot(carState.position.x - DESERT.center[0], carState.position.z - DESERT.center[1]) < DESERT.radius + 20 && Math.hypot(carState.position.x, carState.position.z) > RING_RADIUS + 25;
      const viewTarget = inSierra ? SIERRA_VIEW : inDesertView ? DESERT_VIEW : ([0, 0] as const);
      view.x += (viewTarget[0] - view.x) * 0.12;
      view.z += (viewTarget[1] - view.z) * 0.12;
      // Mar e isla
      ctx.fillStyle = "#2fb7d6";
      ctx.beginPath();
      ctx.arc(SIZE / 2, SIZE / 2, SIZE / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.arc(SIZE / 2, SIZE / 2, SIZE / 2, 0, Math.PI * 2);
      ctx.clip();
      for (const [fill, extra] of [["#f3d9a4", 3], ["#86cf60", 0]] as const) {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(X(0), Y(0), ISLAND_RADIUS * k + extra, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(X(SIERRA.center[0]), Y(SIERRA.center[1]), SIERRA.radius * k + extra, 0, Math.PI * 2);
        ctx.fill();
        if (fill !== "#f3d9a4") continue;
        ctx.beginPath();
        ctx.arc(X(DESERT.center[0]), Y(DESERT.center[1]), DESERT.radius * k + extra, 0, Math.PI * 2);
        ctx.fill();
      }
      // Desierto: arena, mesetas, pista y oasis.
      ctx.fillStyle = "#eac785";
      ctx.beginPath();
      ctx.arc(X(DESERT.center[0]), Y(DESERT.center[1]), (DESERT.radius - 3) * k, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#c0673f";
      for (const m of MESAS) {
        ctx.beginPath();
        ctx.arc(X(m.position[0]), Y(m.position[1]), Math.max(2, m.radius * k), 0, Math.PI * 2);
        ctx.fill();
      }
      // Sierra: monte (más oscuro), río, carretera, camino y cumbre.
      ctx.fillStyle = "#6fa651";
      ctx.beginPath();
      ctx.arc(X(SIERRA.center[0]), Y(SIERRA.center[1]), (SIERRA.radius - 14) * k, 0, Math.PI * 2);
      ctx.fill();
      const line = (pts: number[][], color: string, width: number, dash?: number[]) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.setLineDash(dash ?? []);
        ctx.beginPath();
        pts.forEach((p, i) => (i ? ctx.lineTo(X(p[0]!), Y(p[1]!)) : ctx.moveTo(X(p[0]!), Y(p[1]!))));
        ctx.stroke();
        ctx.setLineDash([]);
      };
      line(RIVER.points, "#2fb7d6", 2.5);
      line(SIERRA_ROAD.points, "#4b4656", 3);
      line(SIERRA_TRAIL.points, "#a47a4c", 2.5, [4, 3]);
      line(DESERT_ROAD.points, "#a47a4c", 2.5, [4, 3]);
      ctx.fillStyle = "#5fb94a";
      ctx.beginPath();
      ctx.arc(X(OASIS.position[0]), Y(OASIS.position[1]), Math.max(3, OASIS.plaza * k * 0.8), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#2fb7d6";
      ctx.beginPath();
      ctx.arc(X(OASIS.position[0]), Y(OASIS.position[1]), Math.max(1.5, OASIS.radius * k), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(X(SUMMIT.position[0]), Y(SUMMIT.position[1]) - 6);
      ctx.lineTo(X(SUMMIT.position[0]) + 5.5, Y(SUMMIT.position[1]) + 4);
      ctx.lineTo(X(SUMMIT.position[0]) - 5.5, Y(SUMMIT.position[1]) + 4);
      ctx.closePath();
      ctx.fill();
      // Carreteras
      ctx.strokeStyle = "#4b4656";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(X(0), Y(0), RING_RADIUS * k, 0, Math.PI * 2);
      ctx.stroke();
      for (const r of RADIAL_ROADS) {
        ctx.beginPath();
        ctx.moveTo(X(r.from[0]), Y(r.from[1]));
        ctx.lineTo(X(r.to[0]), Y(r.to[1]));
        ctx.stroke();
      }
      ctx.fillStyle = "#efe1cc";
      ctx.beginPath();
      ctx.arc(X(0), Y(0), PLAZA_RADIUS * k, 0, Math.PI * 2);
      ctx.fill();
      // Camino de tierra y mirador.
      ctx.strokeStyle = "#a47a4c";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      TRAIL.points.forEach(([x, z], i) => (i ? ctx.lineTo(X(x), Y(z)) : ctx.moveTo(X(x), Y(z))));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#6d4527";
      ctx.beginPath();
      const lx = X(LOOKOUT.position[0]);
      const ly = Y(LOOKOUT.position[1]);
      ctx.moveTo(lx, ly - 6);
      ctx.lineTo(lx + 5.5, ly + 4);
      ctx.lineTo(lx - 5.5, ly + 4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // Zonas
      const current = useGame.getState().currentZone;
      for (const z of ZONES) {
        ctx.fillStyle = z.color;
        ctx.beginPath();
        ctx.arc(X(z.position[0]), Y(z.position[1]), z.id === current ? 10 : 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = "#fff";
        ctx.font = "700 9px system-ui";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(z.name[0]!, X(z.position[0]), Y(z.position[1]) + 0.5);
      }
      // Otros jugadores de la sala.
      for (const pl of useMP.getState().players) {
        const last = remote.get(pl.id)?.at(-1);
        if (!last) continue;
        ctx.fillStyle = pl.color;
        ctx.beginPath();
        ctx.arc(X(last.d[0]!), Y(last.d[2]!), 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#1a1624";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      // Ruta GPS hacia el objetivo.
      if (routeState.active && routeState.points.length > 1) {
        ctx.strokeStyle = routeState.color;
        ctx.lineWidth = 3.5;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        routeState.points.forEach(([x, z], i) => (i ? ctx.lineTo(X(x), Y(z)) : ctx.moveTo(X(x), Y(z))));
        ctx.stroke();
      }
      // Objetivo de la misión: anillo pulsante.
      const pr = useProgress.getState();
      const target = pr.missionDismissed ? null : MISSION.find((m) => !pr.visited.includes(m.zone));
      if (target) {
        const z = ZONES.find((zz) => zz.id === target.zone)!;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2.5;
        ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t / 180);
        ctx.beginPath();
        ctx.arc(X(z.position[0]), Y(z.position[1]), 12 + 3 * Math.sin(t / 180), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      // Coche
      const px = X(carState.position.x);
      const py = Y(carState.position.z);
      const fx = Math.sin(carState.yaw);
      const fz = Math.cos(carState.yaw);
      ctx.fillStyle = carState.destroyed ? "#555" : "#ff3b3b";
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px + fx * 8, py + fz * 8);
      ctx.lineTo(px - fx * 5 + fz * 5, py - fz * 5 - fx * 5);
      ctx.lineTo(px - fx * 5 - fz * 5, py - fz * 5 + fx * 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [SIZE]);

  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const k = SIZE / 2 / WORLD;
    const wx = (e.clientX - rect.left - SIZE / 2) / k + view.x;
    const wz = (e.clientY - rect.top - SIZE / 2) / k + view.z;
    const hit = ZONES.find((z) => Math.hypot(z.position[0] - wx, z.position[1] - wz) < 20);
    if (hit) useGame.getState().teleport(hit.id);
  };

  return (
    <div className="pointer-events-auto rounded-full bg-white/90 p-1.5 shadow-lg backdrop-blur">
      <canvas
        ref={canvas}
        onClick={onClick}
        style={{ width: SIZE, height: SIZE }}
        className="block cursor-pointer rounded-full"
        role="img"
        aria-label="Minimapa de la isla. Haz clic en una zona para ir."
      />
    </div>
  );
}
