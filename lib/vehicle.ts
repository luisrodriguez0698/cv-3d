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

/** Día → atardecer → noche (tecla N o botón). De noche se encienden las luces solas. */
export function cycleTimeOfDay() {
  const g = useGame.getState();
  const next = ((g.timeOfDay + 1) % 3) as 0 | 1 | 2;
  g.setTimeOfDay(next);
  if (next === 2 && !g.lightsOn) g.setLights(true);
  if (next === 0 && g.lightsOn) g.setLights(false);
  gameAudio.click();
}

/** ¿El motor puede empujar ya? (encendido y terminado el arranque). */
export function engineReady() {
  const g = useGame.getState();
  return g.engineOn && performance.now() >= g.engineReadyAt;
}
