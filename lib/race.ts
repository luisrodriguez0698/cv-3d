"use client";

import { create } from "zustand";
import { heightAt } from "@/lib/terrain";
import { carState } from "@/lib/carState";
import { parking } from "@/lib/input";
import { onMPEvent, profileExtra, sendProfile, sendRace, useMP, type MPEvent } from "@/lib/multiplayer";
import { useGame } from "@/store/useGame";
import { applyEnv, currentEnv, envLock, randomEnv, type Env } from "@/lib/envSync";
import { ARENA, ARENA_TRACK_IDS, arenaStatus, arenaTracks, checkpointPose, ensureArena, setArenaTrack, type ArenaTrack, type ArenaTrackId } from "@/lib/arena";
import { VEHICLE_TYPES, type VehicleType } from "@/lib/garage";
import { useWorldMode } from "@/lib/worldMode";
import { cameraControl } from "@/lib/cameraControl";

/**
 * Carreras en el mundo de carreras (lib/arena), en sala o en solitario (contrarreloj).
 * Flujo tipo kart: lobby (pista, vueltas, daños, vehículo) → cuenta regresiva → carrera →
 * al cruzar la meta, cámara de dron → podio → votación de la siguiente pista → otra carrera
 * (o volver al mundo abierto). El anfitrión decide los cambios de fase; cada jugador detecta sus
 * propios checkpoints y los comparte. En solitario los mensajes no salen del navegador.
 */

// ── Pistas ──────────────────────────────────────────────────────

export type TrackId = ArenaTrackId;
export type Track = ArenaTrack & { loop: true };
export const TRACKS = Object.fromEntries(Object.entries(arenaTracks()).map(([k, v]) => [k, { ...v, loop: true }])) as Record<TrackId, Track>;
export const TRACK_IDS = ARENA_TRACK_IDS;
/** Radio (m) para dar por pasado un checkpoint. */
export const CP_RADIUS = 12;

// ── Estado ──────────────────────────────────────────────────────

export type DamageMode = "off" | "arcade" | "real";
export interface RaceConfig {
  track: TrackId;
  laps: number;
  damage: DamageMode;
  /** Coches fantasma: sin choques entre jugadores en toda la carrera. */
  ghost: boolean;
  /** Pista congelada: todo el piso es hielo (resbala). Opcional: las versiones viejas no lo mandan. */
  ice?: boolean;
}
export type RaceStage = "off" | "lobby" | "loading" | "countdown" | "running" | "results" | "vote";
export type Vote = TrackId | "random";

export interface Progress {
  lap: number;
  cp: number;
  /** Tiempo de carrera (s) del último checkpoint. */
  t: number;
  finished: number | null;
}

/** Máximo que se espera a que todos carguen la pista antes de dar la salida igualmente. */
export const LOAD_TIMEOUT = 25;
/** Segundos de la cuenta regresiva. */
export const RACE_COUNTDOWN = 4;
/** Tras llegar el primero, segundos que tienen los demás para terminar. */
export const FINISH_GRACE = 40;
/** Segundos del podio antes de votar la siguiente pista. */
export const RESULTS_TIME = 12;
/** Segundos para votar. */
export const VOTE_TIME = 15;

interface RaceState {
  stage: RaceStage;
  /** Contrarreloj (sin sala): todo pasa en este navegador. */
  solo: boolean;
  config: RaceConfig;
  ready: Record<string, boolean>;
  /** Quién está en la sala de espera de la carrera (los que salieron o no entraron no frenan la salida). */
  inLobby: Record<string, boolean>;
  /** Vehículo elegido por cada piloto (lobby y votación). */
  cars: Record<string, VehicleType>;
  /** Mi vehículo para la próxima carrera. */
  myCar: VehicleType;
  /** Vehículo con el que corro ahora (null fuera de carrera). */
  raceCar: VehicleType | null;
  /** Ids en orden de parrilla. */
  grid: string[];
  /** performance.now() del "¡YA!". */
  goAt: number;
  /** Primer jugador en llegar (performance.now()). */
  firstFinishAt: number | null;
  progress: Record<string, Progress>;
  /** Siguiente checkpoint propio y vuelta actual (1..laps). */
  next: number;
  lap: number;
  /** Ordenados por posición al terminar. */
  results: { id: string; time: number | null }[];
  /** Clima sorteado para esta carrera. */
  env: Env | null;
  votes: Record<string, Vote>;
  /** Fin (performance.now()) del podio o de la votación. */
  phaseEndsAt: number;
  /** Récord propio batido en esta carrera. */
  newBest: boolean;
  /** Pilotos que ya cargaron la pista (pantalla de carga). */
  loaded: Record<string, boolean>;
  /** performance.now() en que empezó la carga. */
  loadStart: number;
  /** El anfitrión tiene un lobby abierto (para poder volver a unirse). */
  hostLobby: boolean;
  /** Carrera en pausa (la pone el anfitrión, o uno mismo en la contrarreloj). */
  paused: boolean;
  /** Reanudación en marcha: performance.now() en que se suelta (cuenta regresiva de 3 s). */
  resumeAt: number | null;
}

const DEFAULT_CONFIG: RaceConfig = { track: "bosque", laps: 2, damage: "arcade", ghost: false, ice: false };

export const useRace = create<RaceState>(() => ({
  stage: "off",
  solo: false,
  config: DEFAULT_CONFIG,
  ready: {},
  inLobby: {},
  cars: {},
  myCar: "clasica",
  raceCar: null,
  grid: [],
  goAt: 0,
  firstFinishAt: null,
  progress: {},
  next: 0,
  lap: 1,
  results: [],
  env: null,
  votes: {},
  phaseEndsAt: 0,
  newBest: false,
  loaded: {},
  loadStart: 0,
  hostLobby: false,
  paused: false,
  resumeAt: null,
}));

/** Reloj en vivo (s), sin re-renderizar React. */
export const raceClock = { time: 0 };

export const me = () => useMP.getState().selfId ?? "solo";
export const isHost = () => {
  if (useRace.getState().solo) return true;
  const s = useMP.getState();
  return !!s.selfId && s.hostId === s.selfId;
};
export const lapsFor = (c: RaceConfig) => c.laps;

// ── Récords (contrarreloj y en sala) ────────────────────────────

const bestKey = (track: TrackId, laps: number) => `cv3d:best:${track}:${laps}`;
export function bestTime(track: TrackId, laps: number): number | null {
  try {
    const v = Number(localStorage.getItem(bestKey(track, laps)));
    return v > 0 ? v : null;
  } catch {
    return null;
  }
}
function saveBest(track: TrackId, laps: number, t: number) {
  const prev = bestTime(track, laps);
  if (prev !== null && prev <= t) return false;
  try {
    localStorage.setItem(bestKey(track, laps), String(t));
  } catch {
    /* sin localStorage */
  }
  return true;
}

// ── Envío: a la sala o, en solitario, directo a este navegador ──

function send(d: Record<string, unknown>) {
  if (useRace.getState().solo) {
    const id = me();
    queueMicrotask(() => handle({ t: "r", id, host: true, d }, true));
    return;
  }
  sendRace(d);
}

// ── Acciones ────────────────────────────────────────────────────

/** Abre el lobby. En solitario es la contrarreloj; en sala, el anfitrión lo abre para todos. */
export function openLobby(solo = false) {
  const st = useRace.getState();
  if (st.stage === "loading" || st.stage === "countdown" || st.stage === "running") return;
  if (!solo && !isHost()) {
    // En la sala solo el anfitrión crea carreras; los demás se unen a la que esté abierta.
    if (!st.hostLobby) {
      useGame.getState().showNotice("👑 Solo el anfitrión de la sala puede crear carreras", 3000);
      return;
    }
    joinHostLobby(st.config, false);
    sendRace({ k: "hello" });
    return;
  }
  const myCar = st.raceCar ?? useMP.getState().car.type;
  useRace.setState({ stage: "lobby", solo, ready: {}, inLobby: {}, myCar, cars: { [me()]: myCar } });
  if (solo) return;
  sendRace({ k: "lobby", config: st.config });
}

/** El anfitrión abrió carrera: entro a la sala de espera (sin estar listo: primero elijo vehículo y color). */
function joinHostLobby(config: RaceConfig, notice: boolean) {
  const st = useRace.getState();
  if (st.solo) {
    // Estaba en la contrarreloj: si no está corriendo, se le saca para unirse.
    if (st.stage === "loading" || st.stage === "countdown" || st.stage === "running") {
      useGame.getState().showNotice("🏁 El anfitrión abrió una carrera: sal de la contrarreloj para unirte", 4000);
      useRace.setState({ hostLobby: true });
      return;
    }
    resetLocal();
  }
  const myCar = useRace.getState().raceCar ?? useMP.getState().car.type;
  useRace.setState({ stage: "lobby", solo: false, config, ready: {}, inLobby: { [me()]: true }, myCar, cars: { [me()]: myCar }, hostLobby: true });
  sendRace({ k: "ready", v: false, here: true, car: myCar });
  if (notice) useGame.getState().showNotice("🏁 El anfitrión abrió una carrera: elige tu vehículo y dale «Listo»", 3500);
}

export function setConfig(patch: Partial<RaceConfig>) {
  if (!isHost()) return;
  const config = { ...useRace.getState().config, ...patch };
  useRace.setState({ config });
  if (!useRace.getState().solo) sendRace({ k: "cfg", config });
}

/** Elige vehículo para la próxima carrera. */
export function pickCar(type: VehicleType) {
  const s = useRace.getState();
  useRace.setState({ myCar: type, cars: { ...s.cars, [me()]: type } });
  if (!s.solo && (s.stage === "lobby" || s.stage === "vote")) sendRace({ k: "car", type });
}

export function setReady(v: boolean) {
  send({ k: "ready", v, here: true, car: useRace.getState().myCar });
}

/** Pilotos de la sala de espera que aún no dan «Listo» (el anfitrión no cuenta: él da la salida). */
export function notReadyIds() {
  const s = useRace.getState();
  const host = useMP.getState().hostId;
  return useMP
    .getState()
    .players.filter((p) => p.id !== host && s.inLobby[p.id] && !s.ready[p.id])
    .map((p) => p.id);
}

/** Salida: el anfitrión fija la parrilla con quienes están listos. */
export function startRace() {
  if (!isHost()) return;
  const s = useRace.getState();
  const ids = s.solo ? [me()] : [me(), ...useMP.getState().players.filter((p) => s.ready[p.id]).map((p) => p.id)];
  send({ k: "start", grid: ids, config: s.config, env: randomEnv(), cars: { ...s.cars, [me()]: s.myCar } });
}

/** Vuelve al mundo abierto. El anfitrión, si estaba en una carrera de la sala, la termina para todos. */
export function leaveRace() {
  const s = useRace.getState();
  if (!s.solo && s.stage !== "off") {
    if (isHost() && s.stage !== "lobby") sendRace({ k: "end" });
    else if (isHost()) sendRace({ k: "end" });
    else if (s.stage === "lobby") sendRace({ k: "ready", v: false, here: false });
    else sendRace({ k: "quit" });
  }
  resetLocal();
}

/** Repetir la misma pista (solo en contrarreloj o el anfitrión). */
export function restartRace() {
  if (!isHost()) return;
  const s = useRace.getState();
  send({ k: "start", grid: s.solo ? [me()] : sessionIds(), config: s.config, env: randomEnv(), cars: { ...s.cars, [me()]: s.myCar } });
}

/** Segundos de cuenta regresiva al reanudar. */
export const RESUME_COUNTDOWN = 3;
let pausedAt = 0;

/** Pausar / reanudar (anfitrión para todos; en la contrarreloj, uno mismo). */
export function togglePause() {
  const s = useRace.getState();
  if (s.stage !== "running" || !isHost() || s.resumeAt !== null) return;
  send({ k: "pause", v: !s.paused });
}

/** Lo llama OnlineRace cada fotograma con la carrera en pausa: suelta los coches al acabar la cuenta. */
export function pauseTick() {
  const s = useRace.getState();
  if (!s.paused) return false;
  if (s.resumeAt !== null && performance.now() >= s.resumeAt) {
    // El tiempo en pausa no cuenta para el margen de llegada.
    const paused = performance.now() - pausedAt;
    useRace.setState({ paused: false, resumeAt: null, firstFinishAt: s.firstFinishAt !== null ? s.firstFinishAt + paused : null });
    carState.frozen = false;
    return false;
  }
  carState.frozen = true;
  return true;
}

/** Pasar ya a la votación (sin esperar a que acabe el podio). */
export function goVote() {
  if (useRace.getState().stage !== "results") return;
  if (isHost()) send({ k: "voteopen" });
  else enterVote();
}

export function vote(v: Vote) {
  const s = useRace.getState();
  useRace.setState({ votes: { ...s.votes, [me()]: v } });
  // Contrarreloj: no hay a quién esperar, se elige y arranca ya.
  if (s.solo) {
    const track = v === "random" ? TRACK_IDS[Math.floor(Math.random() * TRACK_IDS.length)]! : v;
    send({ k: "start", grid: [me()], config: { ...s.config, track }, env: randomEnv(), cars: { ...s.cars, [me()]: s.myCar } });
    return;
  }
  send({ k: "vote", v, car: s.myCar });
}

// ── Mundo de carreras: entrar y salir ───────────────────────────

/** Dónde estaba el coche en la isla, para volver ahí al salir. */
let islandPose: { position: [number, number, number]; yaw: number } | null = null;
/** Clima de antes de la carrera, para devolverlo al salir. */
let worldEnv: Env | null = null;

function enterArena() {
  if (useWorldMode.getState().arena) return false;
  const p = carState.position;
  if (p.x < ARENA.center[0] - 1000) islandPose = { position: [p.x, p.y + 1, p.z], yaw: carState.yaw };
  ensureArena();
  useWorldMode.setState({ arena: true });
  return true;
}

function exitArena() {
  if (!useWorldMode.getState().arena) return;
  useWorldMode.setState({ arena: false });
  const pose = islandPose ?? { position: [0, 4, 30] as [number, number, number], yaw: 0 };
  carState.placeRequest = { position: [pose.position[0], heightAt(pose.position[0], pose.position[2]) + 1.4, pose.position[2]], yaw: pose.yaw, repair: true };
  islandPose = null;
}

function setRaceCar(type: VehicleType | null) {
  useRace.setState({ raceCar: type });
  profileExtra.raceType = type;
  sendProfile();
}

function resetLocal() {
  envLock.race = false;
  if (worldEnv) applyEnv(worldEnv);
  worldEnv = null;
  exitArena();
  setRaceCar(null);
  cameraControl.drone.active = false;
  cameraControl.drone.target = null;
  useRace.setState({ stage: "off", solo: false, paused: false, resumeAt: null, ready: {}, inLobby: {}, progress: {}, results: [], firstFinishAt: null, next: 0, lap: 1, votes: {}, grid: [], newBest: false });
  carState.frozen = false;
  carState.respawnPoint = null;
  carState.respawnDelay = null;
  carState.noDamage = false;
}

/** Posición de salida en la parrilla: de dos en dos, 7 m entre filas, siguiendo el trazado hacia atrás. */
export function gridSlot(track: Track, i: number): { position: [number, number, number]; yaw: number } {
  const n = track.path.length;
  const back = 8 + Math.floor(i / 2) * 7;
  const k = (n - Math.round(back / 5)) % n;
  const a = track.path[(k - 1 + n) % n]!;
  const b = track.path[(k + 1) % n]!;
  const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
  const side = i % 2 === 0 ? -2.8 : 2.8;
  const x = track.path[k]![0] + Math.cos(yaw) * side;
  const z = track.path[k]![1] - Math.sin(yaw) * side;
  return { position: [x, heightAt(x, z) + 1.5, z], yaw };
}

/** Salida recibida: pantalla de carga → montar la pista → colocar el coche → avisar "cargado". */
function beginLoading(grid: string[], config: RaceConfig, env: Env | undefined, cars: Record<string, VehicleType>) {
  const mine = me();
  const s = useRace.getState();
  if (!grid.includes(mine)) {
    // No estaba listo: se queda en la isla.
    if (s.stage === "lobby") {
      useRace.setState({ stage: "off" });
      useGame.getState().showNotice("🏁 La carrera empezó sin ti (marca «Estoy listo» la próxima)", 3500);
    }
    return;
  }
  const token = ++loadToken;
  const progress: Record<string, Progress> = {};
  for (const id of grid) progress[id] = { lap: 1, cp: 0, t: 0, finished: null };
  cameraControl.drone.active = false;
  cameraControl.drone.target = null;
  carState.frozen = true;
  useRace.setState({ stage: "loading", config, grid, cars: { ...s.cars, ...cars }, loaded: {}, loadStart: performance.now(), progress, next: 0, lap: 1, results: [], firstFinishAt: null, env: env ?? null, votes: {}, newBest: false, paused: false, resumeAt: null });
  raceClock.time = 0;
  // Todos parejos: automática, 4x4 y sin freno de mano (en carrera no se pueden cambiar).
  parking.on = false;
  useGame.setState({ transmission: "auto", driveMode: "4H", parkingBrake: false });
  // Dejar que se pinte la pantalla de carga antes del trabajo pesado.
  setTimeout(() => {
    if (token !== loadToken || useRace.getState().stage !== "loading") return;
    if (env) {
      if (!worldEnv) worldEnv = currentEnv();
      envLock.race = true;
      applyEnv(env);
    }
    setRaceCar(cars[mine] ?? s.myCar);
    setArenaTrack(config.track);
    enterArena();
    const slot = gridSlot(TRACKS[config.track], Math.max(0, grid.indexOf(mine)));
    carState.respawnPoint = slot;
    carState.noDamage = config.damage === "off";
    carState.respawnDelay = config.damage === "arcade" ? 1.5 : null;
    cameraControl.mode = "chase";
    // Esperar a que la física del suelo exista y a que se compilen los materiales (unos cuadros).
    let frames = 0;
    const wait = () => {
      if (token !== loadToken || useRace.getState().stage === "off") return;
      // Mientras tanto el coche se mantiene en su sitio de salida.
      carState.placeRequest = { ...slot, repair: true };
      if (arenaStatus.physicsFor === config.track) frames++;
      if (frames < 20) {
        requestAnimationFrame(wait);
        return;
      }
      cameraControl.recenterNow = true;
      send({ k: "loaded" });
    };
    requestAnimationFrame(wait);
  }, 120);
}
let loadToken = 0;

/** El anfitrión da la salida: cuenta regresiva para todos a la vez. */
function beginCountdown() {
  const s = useRace.getState();
  if (s.stage !== "loading") return;
  useRace.setState({ stage: "countdown", goAt: performance.now() + RACE_COUNTDOWN * 1000 });
  carState.frozen = true;
}

/** Checkpoint propio pasado (lo llama RaceDriver). */
export function passCheckpoint() {
  const s = useRace.getState();
  const track = TRACKS[s.config.track];
  const t = raceClock.time;
  const cpIndex = s.next;
  const lastCp = cpIndex === track.checkpoints.length - 1;
  const total = lapsFor(s.config);
  // Reaparecer sobre el camino, mirando en el sentido de la pista.
  const cp = checkpointPose(track, cpIndex);
  carState.respawnPoint = { position: [cp.x, cp.y + 1.6, cp.z], yaw: cp.yaw };
  if (lastCp && s.lap >= total) {
    send({ k: "fin", t });
    useRace.setState({ next: track.checkpoints.length });
    // Terminado: el coche frena solo y la cámara pasa a modo dron.
    carState.frozen = true;
    cameraControl.drone.active = true;
    cameraControl.drone.target = null;
    return "finish" as const;
  }
  const next = lastCp ? 0 : cpIndex + 1;
  const lap = lastCp ? s.lap + 1 : s.lap;
  useRace.setState({ next, lap });
  send({ k: "cp", lap, cp: next, t });
  return lastCp ? ("lap" as const) : ("cp" as const);
}

/** Orden actual: más vueltas y checkpoints primero; a igualdad, quien llegó antes al último. */
export function standings(): string[] {
  const s = useRace.getState();
  const n = TRACKS[s.config.track].checkpoints.length;
  const score = (p: Progress | undefined) => (p ? (p.finished !== null ? 1e6 - p.finished : p.lap * n + p.cp) : -1);
  return [...s.grid].sort((a, b) => {
    const pa = s.progress[a];
    const pb = s.progress[b];
    const d = score(pb) - score(pa);
    if (d !== 0) return d;
    return (pa?.t ?? 0) - (pb?.t ?? 0);
  });
}

/** Pilotos de la sesión que siguen en la sala. */
function sessionIds() {
  const s = useRace.getState();
  if (s.solo) return [me()];
  const present = new Set([me(), ...useMP.getState().players.map((p) => p.id)]);
  return s.grid.filter((id) => present.has(id));
}

function finishCheck() {
  const s = useRace.getState();
  if (s.stage !== "running") return;
  const ids = sessionIds();
  const allDone = ids.every((id) => s.progress[id]?.finished !== null && s.progress[id]?.finished !== undefined);
  const timeout = s.firstFinishAt !== null && performance.now() - s.firstFinishAt > FINISH_GRACE * 1000;
  if (!allDone && !timeout) return;
  const order = standings().filter((id) => ids.includes(id));
  const mine = s.progress[me()]?.finished ?? null;
  const newBest = mine !== null && saveBest(s.config.track, s.config.laps, mine);
  useRace.setState({ stage: "results", results: order.map((id) => ({ id, time: s.progress[id]?.finished ?? null })), phaseEndsAt: performance.now() + RESULTS_TIME * 1000, newBest });
  carState.frozen = true;
  cameraControl.drone.active = true;
}

function enterVote() {
  const s = useRace.getState();
  if (s.stage !== "results") return;
  useRace.setState({ stage: "vote", votes: {}, phaseEndsAt: performance.now() + (s.solo ? 1e9 : VOTE_TIME * 1000) });
}

/** El anfitrión cuenta los votos y da la salida de la siguiente. */
function resolveVote() {
  const s = useRace.getState();
  const ids = sessionIds();
  const tally: Record<string, number> = {};
  for (const id of ids) {
    const v = s.votes[id];
    if (v) tally[v] = (tally[v] ?? 0) + 1;
  }
  const max = Math.max(0, ...Object.values(tally));
  const top = Object.keys(tally).filter((k) => tally[k] === max) as Vote[];
  let pick: Vote = top.length ? top[Math.floor(Math.random() * top.length)]! : "random";
  if (pick === "random") pick = TRACK_IDS[Math.floor(Math.random() * TRACK_IDS.length)]!;
  send({ k: "start", grid: ids, config: { ...s.config, track: pick }, env: randomEnv(), cars: { ...s.cars, [me()]: s.myCar } });
}

/** Cada medio segundo (RaceDriver): fin de carrera, paso a votación y recuento. */
export function raceTick() {
  const s = useRace.getState();
  if (s.stage === "loading" && isHost()) {
    const ids = sessionIds();
    const all = ids.every((id) => s.loaded[id]);
    if ((all && s.loaded[me()]) || performance.now() - s.loadStart > LOAD_TIMEOUT * 1000) send({ k: "go" });
  } else if (s.stage === "running") finishCheck();
  // (En sala, después del podio decide el anfitrión: repetir, otra pista o terminar. Ya no hay votación automática.)
  else if (s.stage === "vote" && isHost() && !s.solo) {
    const ids = sessionIds();
    const all = ids.length > 0 && ids.every((id) => s.votes[id]);
    if (all || performance.now() > s.phaseEndsAt) resolveVote();
  }
}
export const checkRaceEnd = finishCheck;

// ── Mensajes ────────────────────────────────────────────────────

interface RaceMsg {
  k: string;
  to?: string;
  env?: { tod?: number; rain?: boolean };
  config?: RaceConfig;
  v?: boolean | Vote;
  here?: boolean;
  type?: VehicleType;
  car?: VehicleType;
  cars?: Record<string, VehicleType>;
  grid?: string[];
  lap?: number;
  cp?: number;
  t?: number;
}

const validCar = (c: unknown): c is VehicleType => typeof c === "string" && (VEHICLE_TYPES as string[]).includes(c);
const validTrack = (t: unknown): t is TrackId => typeof t === "string" && (TRACK_IDS as string[]).includes(t);
const cleanCars = (c: unknown) => Object.fromEntries(Object.entries((c as Record<string, unknown>) ?? {}).filter(([, v]) => validCar(v))) as Record<string, VehicleType>;

function handle(e: MPEvent, local = false) {
  const st = useRace.getState();
  // El lobby del anfitrión llega aunque esté en la contrarreloj (para jalarlo a la carrera).
  const hostCall = e.t === "r" && e.host && !local && ((e.d as RaceMsg).k === "lobby" || ((e.d as RaceMsg).k === "invite" && (e.d as RaceMsg).to === useMP.getState().selfId));
  if (st.solo && !local && !hostCall) return;
  if (e.t === "join") {
    // Alguien entró mientras el anfitrión arma una carrera: se le abre el lobby a él.
    if (isHost() && st.stage === "lobby") sendRace({ k: "invite", to: e.id, config: st.config });
    return;
  }
  if (e.t === "leave") {
    // Salí de la sala (sin id) o se fue alguien: ¿termina la carrera?
    if (!e.id) resetLocal();
    else finishCheck();
    return;
  }
  if (e.t !== "r" || !e.id) return;
  const d = e.d as RaceMsg;
  const s = useRace.getState();
  switch (d.k) {
    case "lobby":
      if (!e.host || !d.config || !validTrack(d.config.track)) return;
      // También desde el podio: el anfitrión eligió "Otra pista" y vuelven todos a la sala de espera.
      if (!s.solo && s.stage !== "off" && s.stage !== "lobby" && s.stage !== "results" && s.stage !== "vote") return;
      joinHostLobby(d.config, s.stage === "off" || s.solo);
      return;
    case "invite":
      if (!e.host || !d.config || !validTrack(d.config.track) || d.to !== useMP.getState().selfId) return;
      if (!s.solo && s.stage !== "off") return;
      joinHostLobby(d.config, true);
      return;
    case "cfg":
      if (e.host && d.config && validTrack(d.config.track)) useRace.setState({ config: d.config });
      return;
    case "hello":
      if (isHost() && s.stage === "lobby") sendRace({ k: "cfg", config: s.config });
      return;
    case "ready":
      useRace.setState({
        ready: { ...s.ready, [e.id]: !!d.v },
        inLobby: typeof d.here === "boolean" ? { ...s.inLobby, [e.id]: d.here } : s.inLobby,
        cars: validCar(d.car) ? { ...s.cars, [e.id]: d.car } : s.cars,
      });
      return;
    case "car":
      if (validCar(d.type)) useRace.setState({ cars: { ...s.cars, [e.id]: d.type } });
      return;
    case "start": {
      if (!e.host || !d.grid || !d.config || !validTrack(d.config.track)) return;
      if (s.hostLobby) useRace.setState({ hostLobby: false });
      if (s.stage === "loading" || s.stage === "countdown" || s.stage === "running" || s.stage === "off") return;
      const env = d.env && (d.env.tod === 0 || d.env.tod === 1 || d.env.tod === 2) ? ({ tod: d.env.tod, rain: !!d.env.rain } as Env) : undefined;
      beginLoading(d.grid, d.config, env, cleanCars(d.cars));
      return;
    }
    case "end":
      if (e.host) useRace.setState({ hostLobby: false });
      if (e.host && s.stage !== "off" && !s.solo) {
        if (s.stage !== "lobby") useGame.getState().showNotice("🏁 El anfitrión terminó la sesión de carreras", 2800);
        resetLocal();
      }
      return;
    case "quit":
      useRace.setState({ grid: s.grid.filter((id) => id !== e.id) });
      finishCheck();
      return;
    case "cp": {
      const p = s.progress[e.id];
      if (!p) return;
      useRace.setState({ progress: { ...s.progress, [e.id]: { ...p, lap: d.lap ?? p.lap, cp: d.cp ?? p.cp, t: d.t ?? p.t } } });
      return;
    }
    case "fin": {
      const p = s.progress[e.id];
      if (!p) return;
      useRace.setState({ progress: { ...s.progress, [e.id]: { ...p, finished: d.t ?? 0, t: d.t ?? p.t } }, firstFinishAt: s.firstFinishAt ?? performance.now() });
      finishCheck();
      return;
    }
    case "loaded":
      useRace.setState({ loaded: { ...s.loaded, [e.id]: true } });
      return;
    case "go":
      if (e.host) beginCountdown();
      return;
    case "pause":
      if (!e.host || s.stage !== "running") return;
      if (d.v) {
        pausedAt = performance.now();
        carState.frozen = true;
        useRace.setState({ paused: true, resumeAt: null });
        useGame.getState().showNotice(s.solo ? "⏸️ Pausa" : "⏸️ El anfitrión pausó la carrera", 2000);
      } else if (s.paused) useRace.setState({ resumeAt: performance.now() + RESUME_COUNTDOWN * 1000 });
      return;
    case "voteopen":
      if (e.host) enterVote();
      return;
    case "vote": {
      const v = d.v;
      if (v !== "random" && !validTrack(v)) return;
      useRace.setState({ votes: { ...s.votes, [e.id]: v }, cars: validCar(d.car) ? { ...s.cars, [e.id]: d.car } : s.cars });
      return;
    }
  }
}

if (typeof window !== "undefined") onMPEvent((e) => handle(e));

/** ¿Carrera "solo empujones"? (sin vida: se ocultan la barra de estado, reparar y la vida ajena). */
export const useNoHealth = () => useRace((s) => (s.stage === "loading" || s.stage === "countdown" || s.stage === "running") && s.config.damage === "off");
