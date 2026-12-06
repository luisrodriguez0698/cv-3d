import { gameAudio } from "@/lib/audio";
import { useGame } from "@/store/useGame";

/** Tiempo que tarda el motor en arrancar (coincide con el sonido del burro de arranque). */
export const CRANK_MS = 900;

/** Enciende o apaga el motor (tecla I o botón 🔑). */
export function toggleEngine() {
  const g = useGame.getState();
  if (g.engineOn) {
    g.setEngine(false, 0);
    return;
  }
  gameAudio.start();
  gameAudio.crank();
  g.setEngine(true, performance.now() + CRANK_MS);
}

/** Enciende o apaga las luces (tecla L o botón 💡). */
export function toggleLights() {
  const g = useGame.getState();
  g.setLights(!g.lightsOn);
  gameAudio.click();
}

export function toggleHazards() {
  const g = useGame.getState();
  g.setHazards(!g.hazards);
  gameAudio.click();
}

/** Colores del underglow (índice 0 = apagado). */
export const UNDERGLOW_COLORS: (string | null)[] = [null, "#00e5ff", "#ff2bd6", "#39ff6a", "#ffb020", "#7c5cff"];

/** Cambia el color del underglow o lo apaga (tecla U o botón). */
export function cycleUnderglow() {
  const g = useGame.getState();
  g.setUnderglow((g.underglow + 1) % UNDERGLOW_COLORS.length);
  gameAudio.click();
}

/** Día → atardecer → noche (tecla N o botón). De noche se encienden las luces solas. */
export function cycleTimeOfDay() {
  const g = useGame.getState();
  const next = ((g.timeOfDay + 1) % 3) as 0 | 1 | 2;
  g.setTimeOfDay(next);
  if (next === 2 && !g.lightsOn) g.setLights(true);
  if (next === 2 && g.underglow === 0) g.setUnderglow(1);
  if (next === 0 && g.lightsOn) g.setLights(false);
  gameAudio.click();
}

/** Activa / quita la lluvia (tecla T o botón ☔). */
export function toggleRain() {
  const g = useGame.getState();
  g.setRaining(!g.raining);
  gameAudio.click();
}

/** ¿El motor puede empujar ya? (encendido y terminado el arranque). */
export function engineReady() {
  const g = useGame.getState();
  return g.engineOn && performance.now() >= g.engineReadyAt;
}
