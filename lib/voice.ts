"use client";

import { create } from "zustand";
import { carState } from "@/lib/carState";
import { onMPEvent, profileExtra, remote, sendProfile, sendSignal, useMP } from "@/lib/multiplayer";

/**
 * Chat de voz por proximidad. El audio va directo entre navegadores (WebRTC); la sala solo pasa
 * los mensajes para conectarse. Se conecta con quien está a menos de CONNECT m y tiene la voz
 * activada; el volumen baja con la distancia y suena del lado donde está su coche (PannerNode).
 */

const CONNECT = 70;
const DISCONNECT = 95;
const ICE: RTCConfiguration = { iceServers: [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }] };

interface VoiceState {
  enabled: boolean;
  muted: boolean;
  error: string | null;
  /** Quién está hablando ahora (por id). */
  speaking: Record<string, boolean>;
  /** Mi micrófono capta voz. */
  meSpeaking: boolean;
}
export const useVoice = create<VoiceState>(() => ({ enabled: false, muted: false, error: null, speaking: {}, meSpeaking: false }));

interface Peer {
  pc: RTCPeerConnection;
  audio?: HTMLAudioElement;
  panner?: PannerNode;
  analyser?: AnalyserNode;
  pendingIce: RTCIceCandidateInit[];
}
const peers = new Map<string, Peer>();
let local: MediaStream | null = null;
let ctx: AudioContext | null = null;
let localAnalyser: AnalyserNode | null = null;
let loop: ReturnType<typeof setInterval> | null = null;

const myId = () => useMP.getState().selfId ?? "";
const remotePos = (id: string) => remote.get(id)?.at(-1)?.d;

let voiceOut: GainNode | null = null;
let voiceVolume = 1;
/** Volumen de las voces (ajustes, 0..1). */
export function setVoiceVolume(v: number) {
  voiceVolume = v;
  if (ctx && voiceOut) voiceOut.gain.setTargetAtTime(v, ctx.currentTime, 0.05);
}

function audioCtx() {
  if (!ctx) {
    ctx = new AudioContext();
    voiceOut = ctx.createGain();
    voiceOut.gain.value = voiceVolume;
    voiceOut.connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function closePeer(id: string, notify = false) {
  const p = peers.get(id);
  if (!p) return;
  peers.delete(id);
  try {
    p.pc.close();
  } catch {
    /* cerrado */
  }
  p.audio?.remove();
  p.panner?.disconnect();
  if (notify) sendSignal(id, { type: "bye" });
  useVoice.setState((s) => {
    const speaking = { ...s.speaking };
    delete speaking[id];
    return { speaking };
  });
}

function makePeer(id: string): Peer {
  const pc = new RTCPeerConnection(ICE);
  const peer: Peer = { pc, pendingIce: [] };
  peers.set(id, peer);
  if (local) for (const t of local.getTracks()) pc.addTrack(t, local);
  pc.onicecandidate = (e) => {
    if (e.candidate) sendSignal(id, { type: "ice", c: e.candidate.toJSON() });
  };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === "failed") closePeer(id);
  };
  pc.ontrack = (e) => {
    const stream = e.streams[0] ?? new MediaStream([e.track]);
    // Chrome solo entrega el audio remoto a Web Audio si también está en un elemento <audio>.
    const audio = new Audio();
    audio.srcObject = stream;
    audio.muted = true;
    void audio.play().catch(() => undefined);
    peer.audio = audio;
    const ac = audioCtx();
    const src = ac.createMediaStreamSource(stream);
    const panner = ac.createPanner();
    panner.panningModel = "HRTF";
    panner.distanceModel = "linear";
    panner.refDistance = 6;
    panner.maxDistance = CONNECT;
    panner.rolloffFactor = 1;
    const analyser = ac.createAnalyser();
    analyser.fftSize = 512;
    src.connect(analyser);
    src.connect(panner).connect(voiceOut!);
    peer.panner = panner;
    peer.analyser = analyser;
  };
  return peer;
}

async function call(id: string) {
  const peer = makePeer(id);
  const offer = await peer.pc.createOffer();
  await peer.pc.setLocalDescription(offer);
  sendSignal(id, { type: "offer", sdp: offer.sdp });
}

async function onSignal(from: string, d: { type?: string; sdp?: string; c?: RTCIceCandidateInit }) {
  if (d.type === "bye") return closePeer(from);
  if (!useVoice.getState().enabled) return;
  if (d.type === "offer" && d.sdp) {
    closePeer(from);
    const peer = makePeer(from);
    await peer.pc.setRemoteDescription({ type: "offer", sdp: d.sdp });
    for (const c of peer.pendingIce.splice(0)) await peer.pc.addIceCandidate(c).catch(() => undefined);
    const answer = await peer.pc.createAnswer();
    await peer.pc.setLocalDescription(answer);
    sendSignal(from, { type: "answer", sdp: answer.sdp });
    return;
  }
  const peer = peers.get(from);
  if (!peer) return;
  if (d.type === "answer" && d.sdp) {
    await peer.pc.setRemoteDescription({ type: "answer", sdp: d.sdp }).catch(() => undefined);
    for (const c of peer.pendingIce.splice(0)) await peer.pc.addIceCandidate(c).catch(() => undefined);
  } else if (d.type === "ice" && d.c) {
    if (peer.pc.remoteDescription) await peer.pc.addIceCandidate(d.c).catch(() => undefined);
    else peer.pendingIce.push(d.c);
  }
}

const level = (a: AnalyserNode, buf: Uint8Array<ArrayBuffer>) => {
  a.getByteTimeDomainData(buf);
  let sum = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = (buf[i]! - 128) / 128;
    sum += v * v;
  }
  return Math.sqrt(sum / buf.length);
};

/** Cada medio segundo: conectar con quien se acerca, soltar a quien se aleja, ver quién habla. */
function tick() {
  const me = myId();
  const players = useMP.getState().players;
  const p = carState.position;
  for (const pl of players) {
    const d = remotePos(pl.id);
    const dist = d ? Math.hypot(d[0]! - p.x, d[2]! - p.z) : Infinity;
    const has = peers.has(pl.id);
    // Solo llama el de id menor (evita que ambos llamen a la vez); el otro contesta.
    if (!has && pl.voice && dist < CONNECT && me && me < pl.id) void call(pl.id);
    else if (has && (!pl.voice || dist > DISCONNECT)) closePeer(pl.id, true);
  }
  for (const id of peers.keys()) if (!players.some((x) => x.id === id)) closePeer(id);
  const buf = new Uint8Array(new ArrayBuffer(512));
  const speaking: Record<string, boolean> = {};
  for (const [id, peer] of peers) if (peer.analyser) speaking[id] = level(peer.analyser, buf) > 0.04;
  const meSpeaking = !!localAnalyser && !useVoice.getState().muted && level(localAnalyser, buf) > 0.04;
  const prev = useVoice.getState();
  if (JSON.stringify(prev.speaking) !== JSON.stringify(speaking) || prev.meSpeaking !== meSpeaking) useVoice.setState({ speaking, meSpeaking });
}

export async function enableVoice() {
  if (useVoice.getState().enabled) return;
  try {
    local = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch {
    useVoice.setState({ error: "No se pudo usar el micrófono (revisa el permiso del navegador)." });
    return;
  }
  const ac = audioCtx();
  localAnalyser = ac.createAnalyser();
  localAnalyser.fftSize = 512;
  ac.createMediaStreamSource(local).connect(localAnalyser);
  useVoice.setState({ enabled: true, muted: false, error: null });
  profileExtra.voice = true;
  sendProfile();
  if (!loop) loop = setInterval(tick, 500);
}

export function disableVoice() {
  for (const id of [...peers.keys()]) closePeer(id, true);
  local?.getTracks().forEach((t) => t.stop());
  local = null;
  localAnalyser = null;
  if (loop) clearInterval(loop);
  loop = null;
  profileExtra.voice = false;
  sendProfile();
  useVoice.setState({ enabled: false, muted: false, speaking: {}, meSpeaking: false });
}

const meterBuf = new Uint8Array(new ArrayBuffer(512));
/** Nivel del micrófono propio (0..1) para el medidor de los ajustes. */
export function micLevel() {
  if (!localAnalyser || useVoice.getState().muted) return 0;
  return Math.min(1, level(localAnalyser, meterBuf) * 6);
}

/** Para pruebas: estado de cada conexión de voz. */
export const voicePeers = () => [...peers].map(([id, p]) => ({ id, state: p.pc.connectionState, ice: p.pc.iceConnectionState, audio: !!p.analyser }));

export function toggleMute() {
  const muted = !useVoice.getState().muted;
  local?.getAudioTracks().forEach((t) => (t.enabled = !muted));
  useVoice.setState({ muted });
}

/** Posición del oyente (cámara) y de cada voz (su coche); lo llama VoiceSpatial cada fotograma. */
export function updateVoiceSpatial(listener: { x: number; y: number; z: number; fx: number; fy: number; fz: number }) {
  if (!ctx || peers.size === 0) return;
  const L = ctx.listener;
  const t = ctx.currentTime;
  if (L.positionX) {
    L.positionX.setTargetAtTime(listener.x, t, 0.05);
    L.positionY.setTargetAtTime(listener.y, t, 0.05);
    L.positionZ.setTargetAtTime(listener.z, t, 0.05);
    L.forwardX.setTargetAtTime(listener.fx, t, 0.05);
    L.forwardY.setTargetAtTime(listener.fy, t, 0.05);
    L.forwardZ.setTargetAtTime(listener.fz, t, 0.05);
    L.upX.value = 0;
    L.upY.value = 1;
    L.upZ.value = 0;
  }
  for (const [id, peer] of peers) {
    const d = remotePos(id);
    if (!d || !peer.panner) continue;
    peer.panner.positionX.setTargetAtTime(d[0]!, t, 0.05);
    peer.panner.positionY.setTargetAtTime(d[1]! + 1.2, t, 0.05);
    peer.panner.positionZ.setTargetAtTime(d[2]!, t, 0.05);
  }
}

if (typeof window !== "undefined") {
  onMPEvent((e) => {
    if (e.t === "sig" && e.from) void onSignal(e.from, (e.d ?? {}) as { type?: string });
    if (e.t === "leave") {
      if (!e.id) disableVoice();
      else closePeer(e.id);
    }
  });
}
