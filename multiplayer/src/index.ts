import { DurableObject } from "cloudflare:workers";

/**
 * Salas del modo multijugador. Cada código de sala es un Durable Object que reenvía, por WebSocket,
 * el estado de cada coche (posición, giro, luces), el chat escrito y los cambios de nombre.
 * La física la simula cada jugador en su navegador: aquí solo se reparte la información.
 *
 * Usa la API de "hibernación": si nadie manda nada, la sala se duerme y no consume.
 */

interface Env {
  ROOM: DurableObjectNamespace<Room>;
}

/** Jugadores por sala (lo que aguanta bien un móvil dibujando los coches y, más adelante, la voz). */
const MAX_PLAYERS = 8;
const MAX_NAME = 16;
const MAX_CHAT = 200;
/** Separación mínima entre mensajes de chat de un mismo jugador (ms). */
const CHAT_GAP = 700;

/** Webs que pueden conectarse: la de Vercel (y sus vistas previas) y el desarrollo local. */
const ORIGIN_OK = /^https?:\/\/(localhost(:\d+)?|127\.0\.0\.1(:\d+)?|cv-3d[a-z0-9-]*\.vercel\.app)$/;

interface Player {
  id: string;
  name: string;
  color: string;
  /** Vehículo y personalización, codificados por el cliente (texto corto). */
  car: string;
  /** Tiene el chat de voz activado. */
  voice: boolean;
  /** Orden de llegada: el más antiguo es el anfitrión (configura e inicia las carreras). */
  joined: number;
  lastChat: number;
}

const cleanName = (s: string | null) =>
  (s ?? "")
    .replace(/[\u0000-\u001f<>]/g, "")
    .trim()
    .slice(0, MAX_NAME) || "Piloto";
const cleanColor = (s: string | null) => (s && /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : "#e8573f");
const cleanCar = (s: unknown) => (typeof s === "string" && /^[A-Za-z0-9:;,._#-]{0,160}$/.test(s) ? s : "");
const pub = (p: Player) => ({ id: p.id, name: p.name, color: p.color, car: p.car, voice: p.voice });

export class Room extends DurableObject<Env> {
  private players() {
    const out: { ws: WebSocket; p: Player }[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      const p = ws.deserializeAttachment() as Player | null;
      if (p) out.push({ ws, p });
    }
    return out;
  }

  /** Anfitrión: el jugador que lleva más tiempo en la sala. */
  private hostId(except?: WebSocket) {
    let best: Player | null = null;
    for (const { ws, p } of this.players()) if (ws !== except && (!best || p.joined < best.joined)) best = p;
    return best?.id ?? null;
  }

  private broadcast(msg: string, except?: WebSocket) {
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      try {
        ws.send(msg);
      } catch {
        /* socket cerrándose */
      }
    }
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);

    const others = this.players();
    if (others.length >= MAX_PLAYERS) {
      server.send(JSON.stringify({ t: "full", max: MAX_PLAYERS }));
      server.close(4001, "full");
      return new Response(null, { status: 101, webSocket: client });
    }

    const me: Player = {
      id: crypto.randomUUID().slice(0, 8),
      name: cleanName(url.searchParams.get("name")),
      color: cleanColor(url.searchParams.get("color")),
      car: cleanCar(url.searchParams.get("car")),
      voice: false,
      joined: Date.now(),
      lastChat: 0,
    };
    server.serializeAttachment(me);
    server.send(JSON.stringify({ t: "welcome", id: me.id, max: MAX_PLAYERS, host: this.hostId() ?? me.id, players: others.map((o) => pub(o.p)) }));
    this.broadcast(JSON.stringify({ t: "join", player: pub(me) }), server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    // Las ofertas WebRTC (voz) pesan unos KB; el resto de mensajes es corto.
    if (typeof raw !== "string" || raw.length > 16000) return;
    if (raw.length > 2000 && !raw.startsWith('{"t":"sig"')) return;
    const me = ws.deserializeAttachment() as Player | null;
    if (!me) return;
    let msg: { t?: string; d?: unknown; text?: unknown; name?: unknown; color?: unknown; car?: unknown; voice?: unknown; to?: unknown };
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    switch (msg.t) {
      // Estado del coche: [x, y, z, qx, qy, qz, qw, velocidad, volante, banderas]
      case "s": {
        const d = msg.d;
        if (!Array.isArray(d) || d.length > 12 || !d.every((v) => typeof v === "number" && Number.isFinite(v))) return;
        this.broadcast(`{"t":"s","id":"${me.id}","d":${JSON.stringify(d)}}`, ws);
        return;
      }
      case "chat": {
        if (typeof msg.text !== "string") return;
        const text = msg.text.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, MAX_CHAT);
        const now = Date.now();
        if (!text || now - me.lastChat < CHAT_GAP) return;
        me.lastChat = now;
        ws.serializeAttachment(me);
        this.broadcast(JSON.stringify({ t: "chat", id: me.id, name: me.name, color: me.color, text }));
        return;
      }
      case "profile": {
        me.name = cleanName(typeof msg.name === "string" ? msg.name : me.name);
        me.color = cleanColor(typeof msg.color === "string" ? msg.color : me.color);
        if (msg.car !== undefined) me.car = cleanCar(msg.car);
        if (typeof msg.voice === "boolean") me.voice = msg.voice;
        ws.serializeAttachment(me);
        this.broadcast(JSON.stringify({ t: "profile", ...pub(me) }));
        return;
      }
      // Carrera: configuración, salida, checkpoints y meta. Se reparte a todos (también al que lo manda).
      case "r": {
        if (typeof msg.d !== "object" || msg.d === null) return;
        this.broadcast(JSON.stringify({ t: "r", id: me.id, host: this.hostId() === me.id, d: msg.d }));
        return;
      }
      // Señalización WebRTC del chat de voz: solo al destinatario.
      case "sig": {
        if (typeof msg.to !== "string") return;
        for (const { ws: other, p } of this.players()) {
          if (p.id === msg.to) {
            try {
              other.send(JSON.stringify({ t: "sig", from: me.id, d: msg.d }));
            } catch {
              /* cerrado */
            }
          }
        }
        return;
      }
      case "ping":
        ws.send('{"t":"pong"}');
        return;
    }
  }

  async webSocketClose(ws: WebSocket, code: number) {
    const me = ws.deserializeAttachment() as Player | null;
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, "bye");
    } catch {
      /* ya cerrado */
    }
    if (me) this.broadcast(JSON.stringify({ t: "leave", id: me.id, host: this.hostId(ws) }), ws);
  }

  async webSocketError(ws: WebSocket) {
    await this.webSocketClose(ws, 1011);
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/") return new Response("cv3d-salas: ok");
    const m = url.pathname.match(/^\/room\/([A-Z0-9]{4,8})$/);
    if (!m) return new Response("No encontrado", { status: 404 });
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Se espera un WebSocket", { status: 426 });
    const origin = req.headers.get("Origin") ?? "";
    if (!ORIGIN_OK.test(origin)) return new Response("Origen no permitido", { status: 403 });
    const room = env.ROOM.get(env.ROOM.idFromName(m[1]!));
    return room.fetch(req);
  },
};
