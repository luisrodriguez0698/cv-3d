"use client";

import { useSettings } from "@/lib/settings";
import { create } from "zustand";
import { DEFAULT_CAR, decodeCar, encodeCar, type CarConfig } from "@/lib/garage";

/**
 * Modo multijugador: salas por código en el servidor de Cloudflare (carpeta multiplayer/).
 * Cada jugador simula su propio coche y manda su estado ~12 veces por segundo; los coches de los
 * demás se dibujan interpolados (ver RemoteCars). Aquí viven la identidad, la conexión y el chat.
 */

export const MP_URL = process.env.NEXT_PUBLIC_MP_URL ?? "wss://cv3d-salas.luisrodriguez0698.workers.dev";
export const MAX_NAME = 16;
/** Colores de pintura a elegir (el resto del garaje llegará después). */
export const PAINTS = ["#e8573f", "#ffb020", "#22c38e", "#4f8cff", "#b388ff", "#ff6b9a", "#f4eee2", "#2c2a2e"];

const ID_KEY = "cv3d:mp:id";
const NAME_KEY = "cv3d:mp:name";
const COLOR_KEY = "cv3d:mp:color";
const CAR_KEY = "cv3d:mp:car";
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type MPStatus = "off" | "connecting" | "online" | "full" | "error";

export interface RemotePlayer {
  id: string;
  name: string;
  color: string;
  /** Vehículo y personalización codificados (ver lib/garage). */
  car?: string;
  voice?: boolean;
}

export interface ChatMessage {
  key: number;
  name: string;
  color: string;
  text: string;
  /** Mensaje del sistema (alguien entró o salió). */
  system?: boolean;
  at: number;
}

interface MPState {
  /** Identificador propio, generado una vez y guardado en el dispositivo. */
  uid: string;
  name: string;
  color: string;
  /** Vehículo y personalización propios. */
  car: CarConfig;
  status: MPStatus;
  /** Id del anfitrión de la sala (configura e inicia las carreras). */
  hostId: string | null;
  code: string | null;
  selfId: string | null;
  max: number;
  players: RemotePlayer[];
  chat: ChatMessage[];
  panelOpen: boolean;
  chatOpen: boolean;
  /** Latencia propia con la sala (ms, ida y vuelta). */
  ping: number | null;
  /** Lista de jugadores (Tab). */
  listOpen: boolean;
  hydrate: () => void;
  setName: (name: string) => void;
  setColor: (color: string) => void;
  setCar: (patch: Partial<CarConfig>) => void;
  setPanelOpen: (open: boolean) => void;
  setChatOpen: (open: boolean) => void;
  setListOpen: (open: boolean) => void;
}

let chatKey = 0;
const randomCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
export const normalizeCode = (s: string) =>
  s
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);

function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* sin localStorage */
  }
}

export const useMP = create<MPState>((set, get) => ({
  uid: "",
  name: "",
  color: PAINTS[0]!,
  car: { ...DEFAULT_CAR },
  status: "off",
  hostId: null,
  code: null,
  selfId: null,
  max: 8,
  players: [],
  chat: [],
  panelOpen: false,
  chatOpen: false,
  ping: null,
  listOpen: false,
  setListOpen: (listOpen) => set({ listOpen }),
  hydrate: () => {
    if (get().uid) return;
    let uid = "";
    let name = "";
    let color = PAINTS[0]!;
    let car = "";
    try {
      uid = localStorage.getItem(ID_KEY) ?? "";
      name = localStorage.getItem(NAME_KEY) ?? "";
      color = localStorage.getItem(COLOR_KEY) ?? color;
      car = localStorage.getItem(CAR_KEY) ?? "";
    } catch {
      /* sin localStorage */
    }
    if (!uid) {
      uid = crypto.randomUUID();
      store(ID_KEY, uid);
    }
    // Nombre automático editable: "Piloto-4821".
    if (!name) {
      name = `Piloto-${uid.replace(/\D/g, "").slice(0, 4).padEnd(4, "7")}`;
      store(NAME_KEY, name);
    }
    if (!/^#[0-9a-f]{6}$/i.test(color)) color = PAINTS[0]!;
    set({ uid, name, color, car: decodeCar(car) });
  },
  setName: (raw) => {
    const name = raw.replace(/[<>]/g, "").slice(0, MAX_NAME);
    set({ name });
    if (name.trim()) {
      store(NAME_KEY, name.trim());
      sendProfile();
    }
  },
  setColor: (color) => {
    set({ color });
    store(COLOR_KEY, color);
    sendProfile();
  },
  setCar: (patch) => {
    const car = { ...get().car, ...patch };
    set({ car });
    store(CAR_KEY, encodeCar(car));
    sendProfile();
  },
  setPanelOpen: (panelOpen) => set({ panelOpen }),
  setChatOpen: (chatOpen) => set({ chatOpen }),
}));

// ── Estado de los coches remotos (fuera de React: se lee en cada fotograma) ──

export interface Snapshot {
  /** performance.now() al recibirlo. */
  at: number;
  d: number[];
}
/** Últimos estados recibidos de cada jugador (para interpolar). */
export const remote = new Map<string, Snapshot[]>();

let ws: WebSocket | null = null;
let wantCode: string | null = null;
let retries = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let pingTimer: ReturnType<typeof setInterval> | null = null;
let pingSentAt = 0;

function addChat(m: Omit<ChatMessage, "key" | "at">) {
  useMP.setState((s) => ({ chat: [...s.chat.slice(-40), { ...m, key: ++chatKey, at: Date.now() }] }));
}

function sendRaw(obj: unknown) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
}

/** Datos extra del perfil que mantienen otros módulos (voz). */
export const profileExtra = { voice: false, raceType: null as CarConfig["type"] | null };

export function sendProfile() {
  const s = useMP.getState();
  if (s.status === "online" && s.name.trim()) sendRaw({ t: "profile", name: s.name.trim(), color: s.color, car: encodeCar(profileExtra.raceType ? { ...s.car, type: profileExtra.raceType } : s.car), voice: profileExtra.voice });
}

/** Estado del coche propio: [x, y, z, qx, qy, qz, qw, velocidad, volante, banderas]. */
export function sendState(d: number[]) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(`{"t":"s","d":${JSON.stringify(d)}}`);
}

/** Mensajes de carrera y de voz para los módulos que los escuchan. */
export interface MPEvent {
  t: "r" | "sig" | "welcome" | "leave" | "join";
  id?: string;
  from?: string;
  host?: boolean;
  d?: unknown;
}
const listeners = new Set<(e: MPEvent) => void>();
export function onMPEvent(l: (e: MPEvent) => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}
/** Evento de carrera (configuración, salida, checkpoints, meta) para toda la sala. */
export function sendRace(d: Record<string, unknown>) {
  sendRaw({ t: "r", d });
}
/** Señalización WebRTC hacia un jugador concreto. */
export function sendSignal(to: string, d: unknown) {
  sendRaw({ t: "sig", to, d });
}

export function sendChat(text: string) {
  const t = text.trim().slice(0, 200);
  if (t) sendRaw({ t: "chat", text: t });
}

function cleanup() {
  if (pingTimer) clearInterval(pingTimer);
  pingTimer = null;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  remote.clear();
}

function open(code: string) {
  const s = useMP.getState();
  s.hydrate();
  const { name, color, car } = useMP.getState();
  useMP.setState({ status: "connecting", code });
  const url = `${MP_URL}/room/${code}?name=${encodeURIComponent(name.trim() || "Piloto")}&color=${encodeURIComponent(color)}&car=${encodeURIComponent(encodeCar(car))}`;
  let sock: WebSocket;
  try {
    sock = new WebSocket(url);
  } catch {
    useMP.setState({ status: "error" });
    return;
  }
  ws = sock;
  sock.onmessage = (e) => {
    if (sock !== ws) return;
    let msg: { t: string; id?: string; d?: unknown; players?: RemotePlayer[]; player?: RemotePlayer; name?: string; color?: string; car?: string; voice?: boolean; text?: string; max?: number; host?: unknown; from?: string };
    try {
      msg = JSON.parse(String(e.data));
    } catch {
      return;
    }
    switch (msg.t) {
      case "welcome":
        retries = 0;
        useMP.setState({ status: "online", selfId: msg.id ?? null, hostId: typeof msg.host === "string" ? msg.host : null, players: msg.players ?? [], max: msg.max ?? 8 });
        if (profileExtra.voice) sendProfile();
        for (const l of listeners) l({ t: "welcome" });
        addChat({ name: "", color: "", text: `Entraste a la sala ${code}`, system: true });
        break;
      case "pong":
        if (pingSentAt) {
          const ms = Math.round(performance.now() - pingSentAt);
          const prev = useMP.getState().ping;
          useMP.setState({ ping: prev === null ? ms : Math.round(prev * 0.5 + ms * 0.5) });
          pingSentAt = 0;
        }
        break;
      case "full":
        wantCode = null;
        useMP.setState({ status: "full", max: msg.max ?? 8 });
        break;
      case "join":
        if (msg.player) {
          const p = msg.player;
          useMP.setState((st) => ({ players: [...st.players.filter((x) => x.id !== p.id), p] }));
          if (useSettings.getState().joinNotices) addChat({ name: p.name, color: p.color, text: "entró a la sala", system: true });
          for (const l of listeners) l({ t: "join", id: p.id });
        }
        break;
      case "leave": {
        const p = useMP.getState().players.find((x) => x.id === msg.id);
        useMP.setState((st) => ({ players: st.players.filter((x) => x.id !== msg.id), hostId: typeof msg.host === "string" ? msg.host : st.hostId }));
        for (const l of listeners) l({ t: "leave", id: msg.id });
        if (msg.id) remote.delete(msg.id);
        if (p && useSettings.getState().joinNotices) addChat({ name: p.name, color: p.color, text: "salió de la sala", system: true });
        break;
      }
      case "profile":
        useMP.setState((st) => ({ players: st.players.map((x) => (x.id === msg.id ? { ...x, name: msg.name ?? x.name, color: msg.color ?? x.color, car: msg.car ?? x.car, voice: msg.voice ?? x.voice } : x)) }));
        break;
      case "r":
      case "sig":
        for (const l of listeners) l(msg as MPEvent);
        break;
      case "s": {
        if (!msg.id || !Array.isArray(msg.d)) break;
        let buf = remote.get(msg.id);
        if (!buf) remote.set(msg.id, (buf = []));
        buf.push({ at: performance.now(), d: msg.d as number[] });
        if (buf.length > 8) buf.shift();
        break;
      }
      case "chat":
        addChat({ name: msg.name ?? "?", color: msg.color ?? "#fff", text: msg.text ?? "" });
        break;
    }
  };
  sock.onopen = () => {
    if (pingTimer) clearInterval(pingTimer);
    // Mantiene viva la conexión en redes que cortan los sockets inactivos.
    // Cada 4 s: mide la latencia (y de paso mantiene viva la conexión en redes que cortan sockets inactivos).
    const measure = () => {
      pingSentAt = performance.now();
      sendRaw({ t: "ping" });
    };
    measure();
    pingTimer = setInterval(measure, 4000);
  };
  sock.onclose = () => {
    if (sock !== ws) return;
    ws = null;
    cleanup();
    const st = useMP.getState();
    if (st.status === "full") return;
    // Corte inesperado: reintenta unas veces antes de rendirse.
    if (wantCode && retries < 4) {
      retries++;
      useMP.setState({ status: "connecting", players: [] });
      retryTimer = setTimeout(() => wantCode && open(wantCode), 800 * retries);
    } else if (wantCode) {
      useMP.setState({ status: "error", players: [] });
    }
  };
}

/** Crea una sala nueva con código aleatorio y entra en ella. */
export function createRoom() {
  joinRoom(randomCode());
}

export function joinRoom(raw: string) {
  const code = normalizeCode(raw);
  if (code.length < 4) return;
  leaveRoom(true);
  wantCode = code;
  retries = 0;
  useMP.setState({ chat: [] });
  open(code);
}

export function leaveRoom(silent = false) {
  wantCode = null;
  const sock = ws;
  ws = null;
  cleanup();
  try {
    sock?.close(1000);
  } catch {
    /* ya cerrado */
  }
  useMP.setState({ status: "off", code: null, selfId: null, hostId: null, players: [], ping: null, listOpen: false, ...(silent ? {} : { chat: [] }) });
  for (const l of listeners) l({ t: "leave" });
}

/** Enlace para invitar a alguien a la sala. */
export const inviteLink = (code: string) => `${window.location.origin}/drive?sala=${code}`;
