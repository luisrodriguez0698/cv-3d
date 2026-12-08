"use client";

import { create } from "zustand";
import { heightAt } from "@/lib/terrain";
import { RALLY, RING_RADIUS, SIERRA_ROAD, desertPoint } from "@/lib/world";
import { carState } from "@/lib/carState";
import { onMPEvent, sendRace, useMP } from "@/lib/multiplayer";
import { useGame } from "@/store/useGame";
import { applyEnv, currentEnv, envLock, randomEnv, type Env } from "@/lib/envSync";

/**
 * Carreras en línea. El anfitrión de la sala abre el lobby, elige pista, vueltas, daños y choques,
 * y da la salida; cada jugador detecta sus propios checkpoints y los comparte con la sala.
 * La posición se calcula en cada cliente con lo que reportan los demás.
 */

// ── Pistas ──────────────────────────────────────────────────────

export type TrackId = "circular" | "desierto" | "sierra" | "isla";
export interface Track {
  id: TrackId;
  name: string;
  emoji: string;
  desc: string;
  /** Circuito cerrado (se dan vueltas) o tramo de punto a punto. */
  loop: boolean;
  start: { position: [number, number]; yaw: number };
  /** Checkpoints en orden; el último es la meta (en circuitos, la misma línea de salida). */
  checkpoints: [number, number][];
}

const yawTo = (a: [number, number], b: [number, number]) => Math.atan2(b[0] - a[0], b[1] - a[1]);
const ring = (deg: number): [number, number] => [Math.cos((deg * Math.PI) / 180) * RING_RADIUS, Math.sin((deg * Math.PI) / 180) * RING_RADIUS];

function makeTracks(): Record<TrackId, Track> {
  // Circular: una vuelta a la carretera de la isla, sentido horario visto en el mapa.
  const ringStart = ring(75);
  const ringCps = [120, 165, 210, 255, 300, 345, 390, 435].map((d) => ring(d));
  // Desierto: sale del cañón, cruza la laguna del oasis, rodea las mesetas por las dunas y vuelve.
  const dStart = desertPoint(165, 4);
  const dCps = [desertPoint(204, 8), desertPoint(238, -10), desertPoint(248, -44), desertPoint(218, -38), desertPoint(192, -20), dStart];
  // Sierra: tramo cuesta arriba por la carretera del puerto hasta el mirador del cañón.
  const sPts = SIERRA_ROAD.points.map((p) => [p[0]!, p[1]!] as [number, number]);
  const sStart = sPts[1]!;
  return {
    circular: { id: "circular", name: "Circuito de la isla", emoji: "🛣️", desc: "Asfalto, curvas largas y semáforos", loop: true, start: { position: ringStart, yaw: yawTo(ringStart, ring(80)) }, checkpoints: ringCps },
    desierto: { id: "desierto", name: "Dunas del desierto", emoji: "🏜️", desc: "Tierra, saltos y la laguna del oasis", loop: true, start: { position: dStart, yaw: yawTo(dStart, dCps[0]!) }, checkpoints: dCps },
    sierra: { id: "sierra", name: "Puerto de la sierra", emoji: "⛰️", desc: "Tramo cuesta arriba hasta el cañón", loop: false, start: { position: sStart, yaw: yawTo(sStart, sPts[2]!) }, checkpoints: sPts.slice(3) },
    isla: { id: "isla", name: "Rally de la isla", emoji: "🏁", desc: "Campo a través hasta el mirador", loop: false, start: { position: RALLY.start.position, yaw: RALLY.start.yaw }, checkpoints: RALLY.checkpoints.map((c) => [c[0], c[1]] as [number, number]) },
  };
}
export const TRACKS = makeTracks();
export const TRACK_IDS = Object.keys(TRACKS) as TrackId[];
/** Radio (m) para dar por pasado un checkpoint. */
export const CP_RADIUS = 11;

// ── Estado ──────────────────────────────────────────────────────

export type DamageMode = "off" | "arcade" | "real";
export interface RaceConfig {
  track: TrackId;
  laps: number;
  damage: DamageMode;
  /** Coches fantasma: sin choques entre jugadores en toda la carrera. */
  ghost: boolean;
}
export type RaceStage = "off" | "lobby" | "countdown" | "running" | "results";

export interface Progress {
  lap: number;
  cp: number;
  /** Tiempo de carrera (s) del último checkpoint. */
  t: number;
  finished: number | null;
}

/** Segundos de la cuenta regresiva. */
export const RACE_COUNTDOWN = 4;
/** Tras llegar el primero, segundos que tienen los demás para terminar. */
const FINISH_GRACE = 45;

interface RaceState {
  stage: RaceStage;
  config: RaceConfig;
  ready: Record<string, boolean>;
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
}

const DEFAULT_CONFIG: RaceConfig = { track: "desierto", laps: 2, damage: "arcade", ghost: false };

export const useRace = create<RaceState>(() => ({
  stage: "off",
  config: DEFAULT_CONFIG,
  ready: {},
  grid: [],
  goAt: 0,
  firstFinishAt: null,
  progress: {},
  next: 0,
  lap: 1,
  results: [],
  env: null,
}));

/** Reloj en vivo (s), sin re-renderizar React. */
export const raceClock = { time: 0 };

const me = () => useMP.getState().selfId ?? "";
export const isHost = () => {
  const s = useMP.getState();
  return !!s.selfId && s.hostId === s.selfId;
};
export const lapsFor = (c: RaceConfig) => (TRACKS[c.track].loop ? c.laps : 1);

// ── Acciones locales ────────────────────────────────────────────

/** Abre el lobby (si eres el anfitrión, también para toda la sala). */
export function openLobby() {
  const st = useRace.getState();
  if (st.stage === "countdown" || st.stage === "running") return;
  useRace.setState({ stage: "lobby", ready: {} });
  if (isHost()) sendRace({ k: "lobby", config: st.config });
  else sendRace({ k: "hello" });
}

export function setConfig(patch: Partial<RaceConfig>) {
  if (!isHost()) return;
  const config = { ...useRace.getState().config, ...patch };
  useRace.setState({ config });
  sendRace({ k: "cfg", config });
}

export function setReady(v: boolean) {
  sendRace({ k: "ready", v });
}

/** Salida: el anfitrión fija la parrilla con quienes están listos. */
export function startRace() {
  if (!isHost()) return;
  const s = useMP.getState();
  const ready = useRace.getState().ready;
  // Corren el anfitrión y quienes marcaron "Listo" en el lobby.
  const grid = [s.selfId!, ...s.players.filter((p) => ready[p.id]).map((p) => p.id)];
  sendRace({ k: "start", grid, config: useRace.getState().config, env: randomEnv() });
}

/** Sale de la carrera (vuelve al mundo abierto). El anfitrión la cierra para todos. */
export function leaveRace() {
  if (isHost() && useRace.getState().stage !== "off") sendRace({ k: "end" });
  else if (useRace.getState().stage === "lobby") sendRace({ k: "ready", v: false });
  resetLocal();
}

/** Clima de antes de la carrera, para devolverlo al salir. */
let worldEnv: Env | null = null;

function resetLocal() {
  envLock.race = false;
  if (worldEnv) applyEnv(worldEnv);
  worldEnv = null;
  useRace.setState({ stage: "off", ready: {}, progress: {}, results: [], firstFinishAt: null, next: 0, lap: 1 });
  carState.frozen = false;
  carState.respawnPoint = null;
  carState.respawnDelay = null;
  carState.noDamage = false;
}

/** Posición de salida en la parrilla: de dos en dos, 7 m entre filas. */
export function gridSlot(track: Track, i: number): { position: [number, number, number]; yaw: number } {
  const [sx, sz] = track.start.position;
  const fx = Math.sin(track.start.yaw);
  const fz = Math.cos(track.start.yaw);
  const back = 6 + Math.floor(i / 2) * 7;
  const side = i % 2 === 0 ? -2.4 : 2.4;
  const x = sx - fx * back + fz * side;
  const z = sz - fz * back - fx * side;
  return { position: [x, heightAt(x, z) + 1.5, z], yaw: track.start.yaw };
}

function beginCountdown(grid: string[], config: RaceConfig, env?: Env) {
  if (env) {
    if (!worldEnv) worldEnv = currentEnv();
    envLock.race = true;
    applyEnv(env);
  }
  const track = TRACKS[config.track];
  const idx = Math.max(0, grid.indexOf(me()));
  const slot = gridSlot(track, idx);
  carState.placeRequest = { ...slot, repair: true };
  carState.frozen = true;
  carState.respawnPoint = slot;
  carState.noDamage = config.damage === "off";
  carState.respawnDelay = config.damage === "arcade" ? 1.5 : null;
  const progress: Record<string, Progress> = {};
  for (const id of grid) progress[id] = { lap: 1, cp: 0, t: 0, finished: null };
  useRace.setState({ stage: "countdown", config, grid, goAt: performance.now() + RACE_COUNTDOWN * 1000, progress, next: 0, lap: 1, results: [], firstFinishAt: null, env: env ?? null });
  raceClock.time = 0;
}

/** Checkpoint propio pasado (lo llama RaceDriver). */
export function passCheckpoint() {
  const s = useRace.getState();
  const track = TRACKS[s.config.track];
  const t = raceClock.time;
  const cpIndex = s.next;
  const lastCp = cpIndex === track.checkpoints.length - 1;
  const total = lapsFor(s.config);
  const [x, z] = track.checkpoints[cpIndex]!;
  const nextPt = track.checkpoints[(cpIndex + 1) % track.checkpoints.length]!;
  carState.respawnPoint = { position: [x, heightAt(x, z) + 1.6, z], yaw: Math.atan2(nextPt[0] - x, nextPt[1] - z) };
  if (lastCp && s.lap >= total) {
    sendRace({ k: "fin", t });
    useRace.setState({ next: track.checkpoints.length });
    return "finish" as const;
  }
  const next = lastCp ? 0 : cpIndex + 1;
  const lap = lastCp ? s.lap + 1 : s.lap;
  useRace.setState({ next, lap });
  sendRace({ k: "cp", lap, cp: next, t });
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

function finishCheck() {
  const s = useRace.getState();
  if (s.stage !== "running") return;
  const ids = s.grid.filter((id) => id === me() || useMP.getState().players.some((p) => p.id === id));
  const allDone = ids.every((id) => s.progress[id]?.finished !== null && s.progress[id]?.finished !== undefined);
  const timeout = s.firstFinishAt !== null && performance.now() - s.firstFinishAt > FINISH_GRACE * 1000;
  if (!allDone && !timeout) return;
  const order = standings().filter((id) => ids.includes(id));
  useRace.setState({ stage: "results", results: order.map((id) => ({ id, time: s.progress[id]?.finished ?? null })) });
  carState.frozen = false;
  carState.respawnPoint = null;
  carState.respawnDelay = null;
  carState.noDamage = false;
}
export const checkRaceEnd = finishCheck;

// ── Mensajes de la sala ─────────────────────────────────────────

interface RaceMsg {
  k: string;
  to?: string;
  env?: { tod?: number; rain?: boolean };
  config?: RaceConfig;
  v?: boolean;
  grid?: string[];
  lap?: number;
  cp?: number;
  t?: number;
}

if (typeof window !== "undefined") {
  onMPEvent((e) => {
    if (e.t === "join") {
      // Alguien entró mientras el anfitrión arma una carrera: se le abre el lobby a él.
      const s = useRace.getState();
      if (isHost() && s.stage === "lobby") sendRace({ k: "invite", to: e.id, config: s.config });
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
        if (!e.host || !d.config) return;
        if (s.stage === "countdown" || s.stage === "running") return;
        useRace.setState({ stage: "lobby", config: d.config, ready: {} });
        return;
      case "invite":
        if (!e.host || !d.config || d.to !== useMP.getState().selfId || s.stage !== "off") return;
        useRace.setState({ stage: "lobby", config: d.config, ready: {} });
        useGame.getState().showNotice("🏁 Se está armando una carrera: márcate como listo", 3500);
        return;
      case "cfg":
        if (e.host && d.config) useRace.setState({ config: d.config });
        return;
      case "hello":
        // Alguien abrió el lobby: el anfitrión le reenvía la configuración.
        if (isHost() && s.stage === "lobby") sendRace({ k: "cfg", config: s.config });
        return;
      case "ready":
        useRace.setState({ ready: { ...s.ready, [e.id]: !!d.v } });
        return;
      case "start":
        if (!e.host || !d.grid || !d.config) return;
        // Solo corren quienes estaban en el lobby (los demás siguen paseando).
        if (s.stage !== "lobby" && s.stage !== "results") return;
        beginCountdown(d.grid, d.config, d.env && (d.env.tod === 0 || d.env.tod === 1 || d.env.tod === 2) ? { tod: d.env.tod, rain: !!d.env.rain } : undefined);
        return;
      case "end":
        if (e.host) resetLocal();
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
    }
  });
}
