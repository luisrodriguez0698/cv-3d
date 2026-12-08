"use client";

import { create } from "zustand";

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
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type MPStatus = "off" | "connecting" | "online" | "full" | "error";

export interface RemotePlayer {
  id: string;
  name: string;
  color: string;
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
  status: MPStatus;
  code: string | null;
  selfId: string | null;
  max: number;
  players: RemotePlayer[];
  chat: ChatMessage[];
  panelOpen: boolean;
  chatOpen: boolean;
  hydrate: () => void;
  setName: (name: string) => void;
  setColor: (color: string) => void;
  setPanelOpen: (open: boolean) => void;
  setChatOpen: (open: boolean) => void;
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
  status: "off",
  code: null,
  selfId: null,
  max: 8,
  players: [],
  chat: [],
  panelOpen: false,
  chatOpen: false,
  hydrate: () => {
    if (get().uid) return;
    let uid = "";
    let name = "";
    let color = PAINTS[0]!;
    try {
      uid = localStorage.getItem(ID_KEY) ?? "";
      name = localStorage.getItem(NAME_KEY) ?? "";
      color = localStorage.getItem(COLOR_KEY) ?? color;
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
    set({ uid, name, color });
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

function addChat(m: Omit<ChatMessage, "key" | "at">) {
  useMP.setState((s) => ({ chat: [...s.chat.slice(-40), { ...m, key: ++chatKey, at: Date.now() }] }));
}

function sendRaw(obj: unknown) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
}

function sendProfile() {
  const s = useMP.getState();
  if (s.status === "online" && s.name.trim()) sendRaw({ t: "profile", name: s.name.trim(), color: s.color });
}

/** Estado del coche propio: [x, y, z, qx, qy, qz, qw, velocidad, volante, banderas]. */
export function sendState(d: number[]) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(`{"t":"s","d":${JSON.stringify(d)}}`);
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
  const { name, color } = useMP.getState();
  useMP.setState({ status: "connecting", code });
  const url = `${MP_URL}/room/${code}?name=${encodeURIComponent(name.trim() || "Piloto")}&color=${encodeURIComponent(color)}`;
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
    let msg: { t: string; id?: string; d?: number[]; players?: RemotePlayer[]; player?: RemotePlayer; name?: string; color?: string; text?: string; max?: number };
    try {
      msg = JSON.parse(String(e.data));
    } catch {
      return;
    }
    switch (msg.t) {
      case "welcome":
        retries = 0;
        useMP.setState({ status: "online", selfId: msg.id ?? null, players: msg.players ?? [], max: msg.max ?? 8 });
        addChat({ name: "", color: "", text: `Entraste a la sala ${code}`, system: true });
        break;
      case "full":
        wantCode = null;
        useMP.setState({ status: "full", max: msg.max ?? 8 });
        break;
      case "join":
        if (msg.player) {
          const p = msg.player;
          useMP.setState((st) => ({ players: [...st.players.filter((x) => x.id !== p.id), p] }));
          addChat({ name: p.name, color: p.color, text: "entró a la sala", system: true });
        }
        break;
      case "leave": {
        const p = useMP.getState().players.find((x) => x.id === msg.id);
        useMP.setState((st) => ({ players: st.players.filter((x) => x.id !== msg.id) }));
        if (msg.id) remote.delete(msg.id);
        if (p) addChat({ name: p.name, color: p.color, text: "salió de la sala", system: true });
        break;
      }
      case "profile":
        useMP.setState((st) => ({ players: st.players.map((x) => (x.id === msg.id ? { ...x, name: msg.name ?? x.name, color: msg.color ?? x.color } : x)) }));
        break;
      case "s": {
        if (!msg.id || !msg.d) break;
        let buf = remote.get(msg.id);
        if (!buf) remote.set(msg.id, (buf = []));
        buf.push({ at: performance.now(), d: msg.d });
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
    pingTimer = setInterval(() => sendRaw({ t: "ping" }), 25000);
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
  useMP.setState({ status: "off", code: null, selfId: null, players: [], ...(silent ? {} : { chat: [] }) });
}

/** Enlace para invitar a alguien a la sala. */
export const inviteLink = (code: string) => `${window.location.origin}/drive?sala=${code}`;
