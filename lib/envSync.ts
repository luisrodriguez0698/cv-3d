"use client";

import { onMPEvent, sendRace, useMP } from "@/lib/multiplayer";
import { useGame } from "@/store/useGame";
import type { TimeOfDay } from "@/lib/environment";

/**
 * Hora del día y lluvia compartidas en la sala.
 * - Mundo abierto: manda el anfitrión; los demás ven lo mismo que él (y no pueden cambiarlo).
 * - Carrera: el anfitrión sortea un clima al dar la salida; al terminar, todo vuelve a como estaba.
 */

export interface Env {
  tod: TimeOfDay;
  rain: boolean;
}

/** Lo pone lib/race mientras hay una carrera en curso (el clima queda fijo). */
export const envLock = { race: false };

const isHost = () => {
  const s = useMP.getState();
  return s.status === "online" && !!s.selfId && s.hostId === s.selfId;
};

export const currentEnv = (): Env => {
  const g = useGame.getState();
  return { tod: g.timeOfDay, rain: g.raining };
};

/** Aplica un clima (con las luces del coche acordes: de noche se encienden solas). */
export function applyEnv(env: Env) {
  const g = useGame.getState();
  if (g.timeOfDay !== env.tod) {
    g.setTimeOfDay(env.tod);
    if (env.tod === 2 && !g.lightsOn) g.setLights(true);
    if (env.tod === 0 && g.lightsOn) g.setLights(false);
  }
  if (g.raining !== env.rain) g.setRaining(env.rain);
}

/** Clima de carrera al azar: más a menudo de día, a veces de noche o con lluvia. */
export function randomEnv(): Env {
  const r = Math.random();
  const tod = (r < 0.45 ? 0 : r < 0.75 ? 1 : 2) as TimeOfDay;
  return { tod, rain: Math.random() < 0.35 };
}

export function envLabel(env: Env) {
  const time = env.tod === 0 ? "☀️ De día" : env.tod === 1 ? "🌅 Atardecer" : "🌙 De noche";
  return env.rain ? `${time} · 🌧️ con lluvia` : time;
}

/**
 * ¿Puedo cambiar la hora / la lluvia? En una sala solo el anfitrión (y nadie durante una carrera).
 * Si no, avisa por qué.
 */
export function canChangeEnv() {
  const online = useMP.getState().status === "online";
  if (envLock.race) {
    useGame.getState().showNotice("🏁 Durante la carrera el clima no cambia", 2200);
    return false;
  }
  if (online && !isHost()) {
    useGame.getState().showNotice("👑 La hora y la lluvia las controla el anfitrión de la sala", 2600);
    return false;
  }
  return true;
}

if (typeof window !== "undefined") {
  // Anfitrión: cada cambio de hora o lluvia se comparte (fuera de carrera).
  let last = "";
  useGame.subscribe((g) => {
    const key = `${g.timeOfDay}|${g.raining}`;
    if (key === last) return;
    last = key;
    if (isHost() && !envLock.race) sendRace({ k: "env", tod: g.timeOfDay, rain: g.raining });
  });

  onMPEvent((e) => {
    // Alguien entró (o yo pasé a ser anfitrión): se le manda el clima actual.
    if ((e.t === "join" || e.t === "leave") && isHost() && !envLock.race) {
      const env = currentEnv();
      sendRace({ k: "env", tod: env.tod, rain: env.rain });
      return;
    }
    if (e.t !== "r" || !e.host || envLock.race) return;
    const d = e.d as { k?: string; tod?: number; rain?: boolean };
    if (d.k !== "env" || isHost()) return;
    const tod = d.tod === 0 || d.tod === 1 || d.tod === 2 ? d.tod : 1;
    applyEnv({ tod, rain: !!d.rain });
  });
}
