"use client";

import { onMPEvent, sendRace, useMP } from "@/lib/multiplayer";
import { useWorld } from "@/store/useWorld";

/**
 * Destrucción compartida en la sala: cuando alguien derriba un árbol o un poste, o hace estallar un
 * barril, se avisa a los demás y en su pantalla pasa lo mismo (con su caída y sus efectos).
 * Quien entra tarde recibe del anfitrión la lista de lo que ya está roto.
 */

export type BreakKind = "tree" | "lamp" | "barrel";
type Breaker = (i: number, dx: number, dz: number, speed: number) => void;

const breakers: Partial<Record<BreakKind, Breaker>> = {};
/** Mientras se aplica un aviso ajeno no se reenvía (evita el eco). */
let applyingRemote = false;

/** Cada componente registra cómo romper sus objetos (con efectos) a partir de un aviso. */
export function registerBreaker(kind: BreakKind, fn: Breaker) {
  breakers[kind] = fn;
  return () => {
    if (breakers[kind] === fn) delete breakers[kind];
  };
}

const online = () => useMP.getState().status === "online";
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Avisa a la sala de algo que se rompió aquí. */
export function shareBreak(kind: BreakKind, i: number, dx = 0, dz = 0, speed = 0) {
  if (applyingRemote || !online()) return;
  sendRace({ k: "w", kind, i, dx: r1(dx), dz: r1(dz), s: r1(speed) });
}

function apply(kind: BreakKind, i: number, dx = 0, dz = 0, speed = 8) {
  const fn = breakers[kind];
  if (!fn || !Number.isInteger(i) || i < 0) return;
  applyingRemote = true;
  try {
    fn(i, dx, dz, speed);
  } finally {
    applyingRemote = false;
  }
}

/** Lo ya roto, para alguien que acaba de entrar (cabe en un mensaje). */
function snapshot() {
  const w = useWorld.getState();
  return { trees: [...w.brokenTrees].slice(0, 120), lamps: [...w.brokenLamps].slice(0, 60), barrels: [...w.explodedBarrels].slice(0, 40) };
}

interface WorldMsg {
  k?: string;
  kind?: BreakKind;
  i?: number;
  dx?: number;
  dz?: number;
  s?: number;
  to?: string;
  trees?: number[];
  lamps?: number[];
  barrels?: number[];
}

if (typeof window !== "undefined") {
  onMPEvent((e) => {
    const me = useMP.getState().selfId;
    if (e.t === "join") {
      const s = useMP.getState();
      if (s.selfId && s.hostId === s.selfId && e.id) sendRace({ k: "ws", to: e.id, ...snapshot() });
      return;
    }
    if (e.t !== "r" || !e.id || e.id === me) return;
    const d = e.d as WorldMsg;
    if (d.k === "w" && d.kind && typeof d.i === "number") apply(d.kind, d.i, d.dx, d.dz, d.s);
    else if (d.k === "ws" && d.to === me) {
      // Sin animaciones masivas al entrar: solo lo que esté roto pasa a estarlo.
      for (const i of d.trees ?? []) apply("tree", i, 0, 0, 0);
      for (const i of d.lamps ?? []) apply("lamp", i, 0, 0, 0);
      for (const i of d.barrels ?? []) apply("barrel", i, 0, 0, 0);
    }
  });
}
