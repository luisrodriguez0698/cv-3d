import { gameAudio } from "@/lib/audio";
import { canChangeEnv } from "@/lib/envSync";
import { useGame } from "@/store/useGame";
import { carState } from "@/lib/carState";
import { parking } from "@/lib/input";
import { useWorldMode } from "@/lib/worldMode";
import { MAX_GEAR, drivetrain, setGear, wheelRpm, type DriveMode } from "@/lib/drivetrain";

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

/** Direccional manual (Z izquierda, X derecha): la misma tecla otra vez la apaga. */
export function toggleBlinker(side: -1 | 1) {
  const g = useGame.getState();
  g.setBlinker(g.blinker === side ? 0 : side);
  gameAudio.click();
}

/** Caja automática ↔ estándar (tecla K o botón). */
/**
 * En las carreras todos corren igual: caja automática y 4x4 (se fija al dar la salida y no se cambia).
 * Devuelve true (y avisa) si estamos en el mundo de carreras.
 */
function raceLocked() {
  if (!useWorldMode.getState().arena) return false;
  useGame.getState().showNotice("🏁 En carrera todos van en automática y 4x4", 1600);
  return true;
}

export function toggleTransmission() {
  if (raceLocked()) return;
  const g = useGame.getState();
  const next = g.transmission === "auto" ? "manual" : "auto";
  useGame.setState({ transmission: next });
  g.showNotice(next === "auto" ? "Caja automática" : "Caja estándar · Shift sube, F baja");
  gameAudio.click();
}

/**
 * Sube (+1) o baja (-1) una marcha. En automática pasa a estándar (como una tiptronic).
 * No deja bajar si el motor se pasaría de vueltas.
 */
export function shift(dir: 1 | -1) {
  if (raceLocked()) return;
  const g = useGame.getState();
  if (g.transmission === "auto") {
    useGame.setState({ transmission: "manual" });
    g.showNotice("Caja estándar · K para volver a automática");
  }
  if (drivetrain.gear < 0) {
    if (dir > 0) setGear(1);
    return;
  }
  const next = drivetrain.gear + dir;
  if (next < 1 || next > MAX_GEAR) return;
  if (dir < 0 && wheelRpm(carState.speed, next, g.driveMode) > 1.05) {
    g.showNotice(`Muy rápido para bajar a ${next}ª`);
    return;
  }
  setGear(next);
  gameAudio.click();
}

const MODES: DriveMode[] = ["2H", "4H", "4L"];
const MODE_TEXT: Record<DriveMode, string> = {
  "2H": "2H · tracción trasera",
  "4H": "4H · 4x4",
  "4L": "4L · 4x4 con reductora (fuerza para subir y salir del lodo)",
};

/** 2H → 4H → 4L (tecla G o botón). Para meter o sacar la reductora hay que detenerse. */
export function cycleDriveMode() {
  if (raceLocked()) return;
  const g = useGame.getState();
  const next = MODES[(MODES.indexOf(g.driveMode) + 1) % MODES.length]!;
  if ((next === "4L" || g.driveMode === "4L") && Math.abs(carState.speed) > 2) {
    g.showNotice(next === "4L" ? "Detente para meter 4L" : "Detente para sacar la 4L");
    return;
  }
  useGame.setState({ driveMode: next });
  g.showNotice(MODE_TEXT[next]);
  gameAudio.click();
}

/** Colores del underglow (índice 0 = apagado). */
export const UNDERGLOW_COLORS: (string | null)[] = [null, "#00e5ff", "#ff2bd6", "#39ff6a", "#ffb020", "#7c5cff"];

/** Limpiaparabrisas: apagado → lento → rápido → apagado (tecla O o botón). */
export function cycleWipers() {
  const g = useGame.getState();
  const next = ((g.wipers + 1) % 3) as 0 | 1 | 2;
  g.setWipers(next);
  g.showNotice(next === 0 ? "Limpiaparabrisas apagado" : next === 1 ? "🧽 Limpiaparabrisas: lento" : "🧽 Limpiaparabrisas: rápido", 1200);
  gameAudio.click();
}

/** Cambia el color del underglow o lo apaga (tecla U o botón). */
export function cycleUnderglow() {
  const g = useGame.getState();
  g.setUnderglow((g.underglow + 1) % UNDERGLOW_COLORS.length);
  gameAudio.click();
}

/** Día → atardecer → noche (tecla N o botón). De noche se encienden las luces solas. */
export function cycleTimeOfDay() {
  if (!canChangeEnv()) return;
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
  if (!canChangeEnv()) return;
  const g = useGame.getState();
  g.setRaining(!g.raining);
  gameAudio.click();
}

/** ¿El motor puede empujar ya? (encendido y terminado el arranque). */
export function engineReady() {
  const g = useGame.getState();
  return g.engineOn && performance.now() >= g.engineReadyAt;
}

/**
 * Freno de mano (Espacio): se pone o se quita con cada pulsación. En el aire Espacio es para
 * las acrobacias, así que ahí no cambia.
 */
export function toggleParkingBrake() {
  if (!carState.grounded) return;
  parking.on = !parking.on;
  const g = useGame.getState();
  g.setParkingBrake(parking.on);
  g.showNotice(parking.on ? "🅿️ Freno de mano puesto" : "Freno de mano quitado", 1200);
  gameAudio.click();
}
