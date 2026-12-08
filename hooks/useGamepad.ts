"use client";

import { useEffect } from "react";
import { pad } from "@/lib/gamepad";
import { input } from "@/lib/input";
import { CAMERA_LIMITS, PHOTO_LIMITS, cameraControl } from "@/lib/cameraControl";
import { useGame } from "@/store/useGame";

/** Zona muerta de los sticks (re-escalada para que no haya salto al salir de ella). */
const DEAD = 0.15;
const dz = (v: number) => (Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD));

/**
 * Botones (mapeo estándar, nombres de Xbox) → tecla equivalente. Con un panel abierto, A/B
 * cierran y la cruceta pasa de panel; en el modo foto, B sale.
 */
function keyFor(i: number): string | null {
  const g = useGame.getState();
  const panel = g.openPanel !== null;
  if (g.photoMode) return i === 1 ? "Escape" : null;
  switch (i) {
    case 0: return panel ? "KeyE" : "Space"; // A: freno de mano
    case 1: return panel ? "Escape" : null; // B: claxon (mantenido)
    case 2: return "KeyE"; // X: ver info
    case 3: return "KeyV"; // Y: vista interior
    case 4: return "KeyF"; // LB: bajar marcha
    case 5: return "ShiftLeft"; // RB: subir marcha
    case 8: return "KeyR"; // View: enderezar
    case 9: return "KeyO"; // Menú: limpiaparabrisas
    case 10: return "KeyQ"; // L3: intermitentes
    case 11: return "KeyC"; // R3: centrar cámara
    case 12: return "KeyL"; // cruceta ↑: luces
    case 13: return "KeyG"; // cruceta ↓: 2H/4H/4L
    case 14: return panel ? "ArrowLeft" : "KeyZ"; // cruceta ←: direccional izquierda
    case 15: return panel ? "ArrowRight" : "KeyX"; // cruceta →: direccional derecha
    default: return null;
  }
}

/** Lee el control en cada fotograma: ejes a `pad`, botones como pulsaciones de tecla. */
export function useGamepad(onKey: (code: string) => void) {
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.getGamepads) return;
    let raf = 0;
    let last = performance.now();
    let connected = false;
    const prev: boolean[] = [];

    const release = () => {
      Object.assign(pad, { active: false, throttle: 0, steer: 0, trick: false, horn: false, index: -1 });
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const list = [...navigator.getGamepads()].filter((p): p is Gamepad => !!p && p.connected);
      const gp = list.find((p) => p.mapping === "standard") ?? list[0];
      if (!gp) {
        if (connected) {
          connected = false;
          release();
          useGame.setState({ gamepad: false });
          useGame.getState().showNotice("🎮 Control desconectado", 1800);
        }
        return;
      }
      if (!connected) {
        connected = true;
        useGame.setState({ gamepad: true });
        useGame.getState().showNotice("🎮 Control conectado: RT acelera, LT frena, A freno de mano", 3000);
        prev.length = 0;
        gp.buttons.forEach((b, i) => (prev[i] = b.pressed)); // no disparar lo que ya estaba pulsado
      }
      pad.active = true;
      pad.index = gp.index;
      const val = (i: number) => gp.buttons[i]?.value ?? 0;
      const down = (i: number) => gp.buttons[i]?.pressed ?? false;
      const game = useGame.getState();

      pad.steer = -dz(gp.axes[0] ?? 0);
      pad.throttle = val(7) - val(6);
      pad.trick = down(0);
      pad.horn = down(1) && game.openPanel === null && !game.photoMode;

      // Stick derecho: cámara (como arrastrar con el ratón).
      const rx = dz(gp.axes[2] ?? 0);
      const ry = dz(gp.axes[3] ?? 0);
      if (rx || ry) {
        const L = game.photoMode ? PHOTO_LIMITS : CAMERA_LIMITS;
        cameraControl.yawOffset -= rx * dt * 2.6;
        cameraControl.pitchOffset = Math.min(L.pitchMax, Math.max(L.pitchMin, cameraControl.pitchOffset + ry * dt * 1.4));
        cameraControl.lastInput = performance.now();
      }

      // Botones: solo al pulsar (flanco).
      gp.buttons.forEach((b, i) => {
        if (b.pressed && !prev[i]) {
          const code = keyFor(i);
          if (code) {
            if (code === "KeyR" && game.openPanel === null) input.resetRequested = true;
            onKey(code);
          }
        }
        prev[i] = b.pressed;
      });
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      release();
    };
  }, [onKey]);
}
