"use client";

import { create } from "zustand";
import { MISSION } from "@/store/useProgress";
import { carState } from "@/lib/carState";
import { autopilot } from "@/lib/input";
import { recenterCamera } from "@/lib/cameraControl";
import { useGame } from "@/store/useGame";
import { useProgress } from "@/store/useProgress";
import { useStunt } from "@/store/useStunt";
import { rallyActive, useRally } from "@/store/useRally";

/** Segundos que la camioneta se queda en cada zona. */
export const TOUR_STOP_SECONDS = 9;

export type TourStage = "driving" | "stopped";

interface TourState {
  active: boolean;
  index: number;
  stage: TourStage;
  /** performance.now() en que empezó la parada actual (se recorre mientras hay un panel abierto). */
  stopStart: number;
  start: () => void;
  stop: () => void;
  next: () => void;
  arrive: () => void;
}

/**
 * Recorrido guiado: la camioneta conduce sola por las 6 zonas (en el orden de la misión),
 * se detiene en cada una y muestra un resumen. Pensado para quien no quiere conducir.
 */
export const useTour = create<TourState>((set, get) => ({
  active: false,
  index: 0,
  stage: "driving",
  stopStart: 0,
  start: () => {
    if (rallyActive()) useRally.getState().cancel();
    const game = useGame.getState();
    game.setOpenPanel(null);
    if (!game.engineOn) useGame.setState({ engineOn: true, engineReadyAt: 0 });
    carState.noDamage = true;
    recenterCamera();
    set({ active: true, index: 0, stage: "driving", stopStart: 0 });
  },
  stop: () => {
    carState.noDamage = false;
    autopilot.active = false;
    autopilot.throttle = 0;
    autopilot.steer = 0;
    autopilot.handbrake = false;
    set({ active: false, stage: "driving" });
    // La pantalla final de la misión se pospone mientras dura el recorrido.
    if (useProgress.getState().showCompletion && useGame.getState().openPanel === null) {
      useProgress.getState().setShowCompletion(false);
      useGame.getState().setOpenPanel("completion");
    }
  },
  arrive: () => set({ stage: "stopped", stopStart: performance.now() }),
  next: () => {
    const i = get().index + 1;
    if (i >= MISSION.length) {
      useStunt.getState().banner({ title: "🎉 ¡Recorrido completo!", subtitle: "Gracias por conocer mi CV", note: "Sigue explorando la isla a tu ritmo" });
      get().stop();
      return;
    }
    recenterCamera();
    set({ index: i, stage: "driving" });
  },
}));

export const tourZone = () => {
  const t = useTour.getState();
  return t.active ? (MISSION[t.index] ?? null) : null;
};
