"use client";

import { routeState } from "@/lib/route";
import { useEffect, useRef } from "react";
import { carState } from "@/lib/carState";
import { ISLAND_RADIUS, LOOKOUT, PLAZA_RADIUS, RADIAL_ROADS, RING_RADIUS, TRAIL, ZONES } from "@/lib/world";
import { useGame } from "@/store/useGame";
import { MISSION, useProgress } from "@/store/useProgress";

const DEFAULT_SIZE = 168;
const WORLD = ISLAND_RADIUS + 12;

/** Minimapa (norte arriba): zonas, carreteras y el coche. Clic en una zona para ir. */
export default function Minimap({ size = DEFAULT_SIZE }: { size?: number }) {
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
    const X = (x: number) => SIZE / 2 + x * k;
    const Y = (z: number) => SIZE / 2 + z * k;

    let raf = 0;
    let last = 0;
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      if (t - last < 66) return; // ~15 fps es suficiente
      last = t;
      ctx.clearRect(0, 0, SIZE, SIZE);
      // Mar e isla
      ctx.fillStyle = "#2fb7d6";
      ctx.beginPath();
      ctx.arc(SIZE / 2, SIZE / 2, SIZE / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f3d9a4";
      ctx.beginPath();
      ctx.arc(SIZE / 2, SIZE / 2, ISLAND_RADIUS * k + 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#86cf60";
      ctx.beginPath();
      ctx.arc(SIZE / 2, SIZE / 2, ISLAND_RADIUS * k, 0, Math.PI * 2);
      ctx.fill();
      // Carreteras
      ctx.strokeStyle = "#4b4656";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(SIZE / 2, SIZE / 2, RING_RADIUS * k, 0, Math.PI * 2);
      ctx.stroke();
      for (const r of RADIAL_ROADS) {
        ctx.beginPath();
        ctx.moveTo(X(r.from[0]), Y(r.from[1]));
        ctx.lineTo(X(r.to[0]), Y(r.to[1]));
        ctx.stroke();
      }
      ctx.fillStyle = "#efe1cc";
      ctx.beginPath();
      ctx.arc(SIZE / 2, SIZE / 2, PLAZA_RADIUS * k, 0, Math.PI * 2);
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
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [SIZE]);

  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const k = SIZE / 2 / WORLD;
    const wx = (e.clientX - rect.left - SIZE / 2) / k;
    const wz = (e.clientY - rect.top - SIZE / 2) / k;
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
