"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { carState } from "@/lib/carState";
import { cameraControl } from "@/lib/cameraControl";
import { autopilot, manualDriving } from "@/lib/input";
import { computeRoute, densify } from "@/lib/route";
import { zoneById } from "@/lib/world";
import { useGame } from "@/store/useGame";
import { MISSION, useProgress } from "@/store/useProgress";
import { TOUR_STOP_SECONDS, useTour } from "@/store/useTour";
import { useStunt } from "@/store/useStunt";

const CRUISE = 17; // m/s ≈ 61 km/h
const SLOW = 7;
const ARRIVE_RADIUS = 11;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Piloto automático del recorrido guiado: sigue la ruta GPS hasta cada zona
 * (punto de mira por delante en la ruta), frena al llegar y espera.
 */
export default function TourDriver() {
  const route = useRef<[number, number][]>([]);
  const recalc = useRef(0);
  const stuck = useRef(0);
  const legTime = useRef(0);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const tour = useTour.getState();
    if (!tour.active) {
      autopilot.active = false;
      return;
    }
    const game = useGame.getState();
    // Si el jugador toma el volante, el recorrido se cancela.
    if (manualDriving() && game.openPanel === null) {
      tour.stop();
      useStunt.getState().banner({ title: "Recorrido pausado", subtitle: "Ahora conduces tú 🚙", note: "Puedes retomarlo desde ▶ Recorrido guiado" });
      return;
    }
    const step = MISSION[tour.index];
    if (!step) return;
    const zone = zoneById(step.zone);
    const p = carState.position;
    const speed = carState.speed;
    autopilot.active = true;

    if (tour.stage === "stopped") {
      autopilot.throttle = 0;
      autopilot.steer = 0;
      autopilot.handbrake = true;
      // Cámara girando despacio alrededor de la camioneta.
      cameraControl.yawOffset += dt * 0.22;
      cameraControl.pitchOffset += (0.12 - cameraControl.pitchOffset) * dt;
      cameraControl.lastInput = performance.now();
      // Con un panel abierto, la cuenta atrás se detiene.
      if (game.openPanel !== null) useTour.setState({ stopStart: tour.stopStart + rawDt * 1000 });
      else if (performance.now() - tour.stopStart > TOUR_STOP_SECONDS * 1000) {
        legTime.current = 0;
        tour.next();
      }
      return;
    }

    // ── Conduciendo hacia la zona ──
    legTime.current += dt;
    const distEnd = Math.hypot(zone.position[0] - p.x, zone.position[1] - p.z);
    if (distEnd < ARRIVE_RADIUS) {
      tour.arrive();
      useProgress.getState().visitZone(step.zone);
      stuck.current = 0;
      return;
    }
    recalc.current -= dt;
    if (recalc.current <= 0 || route.current.length === 0) {
      recalc.current = 0.3;
      route.current = densify(computeRoute(p.x, p.z, zone), 1.5, 400);
    }
    // Punto de mira: avanzar por la ruta una distancia que crece con la velocidad.
    const look = 6 + Math.abs(speed) * 0.4;
    let acc = 0;
    let target = route.current[route.current.length - 1]!;
    for (let i = 1; i < route.current.length; i++) {
      const a = route.current[i - 1]!;
      const b = route.current[i]!;
      acc += Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (acc >= look) {
        target = b;
        break;
      }
    }
    const desired = Math.atan2(target[0] - p.x, target[1] - p.z);
    const err = wrap(desired - carState.yaw);
    autopilot.steer = Math.max(-1, Math.min(1, err * 2.4));
    autopilot.handbrake = false;
    // Velocidad objetivo: más lento al llegar y en curvas cerradas.
    let vTarget = distEnd < 30 ? SLOW : CRUISE;
    vTarget *= 1 - Math.min(0.65, Math.abs(err) * 0.55);
    if (Math.abs(err) > 1.6) vTarget = 5; // hay que dar la vuelta
    const v = Math.max(0, speed);
    autopilot.throttle = v < vTarget ? 1 : v > vTarget + 3 ? -0.7 : 0.2;

    // Atascado (contra un muro, volcado…): saltar al inicio de la zona.
    stuck.current = Math.abs(speed) < 1 && legTime.current > 2 ? stuck.current + dt : 0;
    if (stuck.current > 3) {
      stuck.current = 0;
      game.teleport(step.zone);
    }
  });
  return null;
}
