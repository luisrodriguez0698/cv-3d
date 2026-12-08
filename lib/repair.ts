"use client";

import { create } from "zustand";
import { carState } from "@/lib/carState";
import { useRace } from "@/lib/race";
import { useGame } from "@/store/useGame";

/**
 * Reparar el coche ahí mismo (sin volver al taller de la plaza).
 *  - Mundo abierto: al instante.
 *  - En carrera: hay que estar parado y tarda REPAIR_RACE_S segundos con el coche quieto
 *    (sirve para seguir, pero cuesta tiempo: no es trampa).
 */

export const REPAIR_RACE_S = 3;

/** Reparación en curso (en carrera): cuándo termina, para la barra de progreso. */
export const useRepair = create<{ until: number | null }>(() => ({ until: null }));

let timer: ReturnType<typeof setTimeout> | null = null;

const racing = () => useRace.getState().stage === "running";

export function canRepair() {
  const g = useGame.getState();
  return !g.destroyed && g.health < 100 && useRepair.getState().until === null;
}

export function requestRepair() {
  const game = useGame.getState();
  if (game.destroyed) return; // explotado: reaparece reparado solo
  if (game.health >= 100) {
    game.showNotice("✅ Tu coche ya está como nuevo", 1800);
    return;
  }
  if (useRepair.getState().until !== null) return;
  if (!racing()) {
    carState.repairRequest = true;
    game.showNotice("🔧 ¡Reparado!", 1600);
    return;
  }
  if (Math.abs(carState.speed) > 1.5) {
    game.showNotice("🛑 Frena por completo para reparar", 2000);
    return;
  }
  carState.frozen = true;
  useRepair.setState({ until: performance.now() + REPAIR_RACE_S * 1000 });
  game.showNotice(`🔧 Reparando… (${REPAIR_RACE_S} s)`, REPAIR_RACE_S * 1000);
  timer = setTimeout(finish, REPAIR_RACE_S * 1000);
}

function finish() {
  timer = null;
  if (useRepair.getState().until === null) return;
  useRepair.setState({ until: null });
  // Si la carrera siguió (no terminó ni se salió), el coche vuelve a moverse ya reparado.
  if (racing()) {
    carState.frozen = false;
    carState.repairRequest = true;
    useGame.getState().showNotice("🔧 ¡Reparado! A seguir", 1500);
  }
}

/** Cancelar (al terminar o salir de la carrera). */
export function cancelRepair() {
  if (timer) clearTimeout(timer);
  timer = null;
  useRepair.setState({ until: null });
}

if (typeof window !== "undefined") {
  // Si la carrera termina a media reparación, se cancela (la carrera ya gestiona el coche).
  useRace.subscribe((st, prev) => {
    if (prev.stage === "running" && st.stage !== "running" && useRepair.getState().until !== null) cancelRepair();
  });
}
