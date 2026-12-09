"use client";

import { useEffect } from "react";
import { pad } from "@/lib/gamepad";
import { input, inputBlock } from "@/lib/input";
import { canonPad, controlsCapture, padOf, useControls } from "@/lib/controls";
import { pauseNav, usePause } from "@/lib/pause";
import { CAMERA_LIMITS, PHOTO_LIMITS, cameraControl } from "@/lib/cameraControl";
import { useGame } from "@/store/useGame";

/** Zona muerta de los sticks (re-escalada para que no haya salto al salir de ella). */
const DEAD = 0.15;
const dz = (v: number) => (Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD));

/**
 * Botón (mapeo estándar) → tecla equivalente. Start siempre abre / cierra el menú de pausa; con el
 * menú abierto la cruceta navega, A elige y B vuelve. Con un panel abierto, A/B cierran y la cruceta
 * pasa de panel; en el modo foto, B sale. El resto sigue la configuración del jugador.
 */
function keyFor(i: number): string | null {
  if (i === 9) return "Escape";
  if (usePause.getState().open) return ({ 0: "Enter", 1: "Escape", 12: "ArrowUp", 13: "ArrowDown", 14: "ArrowLeft", 15: "ArrowRight" } as Record<number, string>)[i] ?? null;
  const g = useGame.getState();
  const panel = g.openPanel !== null;
  if (g.photoMode) return i === 1 ? "Escape" : null;
  if (panel) {
    if (i === 0) return "KeyE";
    if (i === 1) return "Escape";
    if (i === 14) return "ArrowLeft";
    if (i === 15) return "ArrowRight";
  }
  const code = canonPad(i);
  if (code === "KeyB") return null; // claxon: se mantiene (pad.horn)
  return code;
}

/** Lee el control en cada fotograma: ejes a `pad`, botones como pulsaciones de tecla. */
export function useGamepad(onKey: (code: string) => void) {
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.getGamepads) return;
    let raf = 0;
    let last = performance.now();
    let connected = false;
    const prev: boolean[] = [];
    let navDir: string | null = null;
    let navNext = 0;

    const release = () => {
      Object.assign(pad, { active: false, throttle: 0, steer: 0, pitch: 0, trick: false, horn: false, index: -1 });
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

      const ctl = useControls.getState();
      const menu = usePause.getState().open;
      pad.steer = -dz(gp.axes[0] ?? 0);
      pad.pitch = -dz(gp.axes[1] ?? 0);
      pad.throttle = val(7) - val(6);
      const hb = padOf("handbrake");
      const hn = padOf("horn");
      pad.trick = hb !== null && down(hb) && !menu;
      pad.horn = hn !== null && down(hn) && game.openPanel === null && !game.photoMode && !menu;

      // En el menú, el stick izquierdo también navega (con repetición si se mantiene).
      if (menu && pauseNav.handle) {
        const sy = gp.axes[1] ?? 0;
        const sx = gp.axes[0] ?? 0;
        const dir = sy < -0.6 ? "ArrowUp" : sy > 0.6 ? "ArrowDown" : sx < -0.6 ? "ArrowLeft" : sx > 0.6 ? "ArrowRight" : null;
        if (dir && (dir !== navDir || now > navNext)) {
          onKey(dir);
          navNext = now + (dir === navDir ? 140 : 380);
        }
        navDir = dir;
      } else navDir = null;

      // Stick derecho: cámara (como arrastrar con el ratón).
      const rx = dz(gp.axes[2] ?? 0);
      const ry = dz(gp.axes[3] ?? 0) * (ctl.invertY ? -1 : 1);
      if ((rx || ry) && !menu) {
        const L = game.photoMode ? PHOTO_LIMITS : CAMERA_LIMITS;
        cameraControl.yawOffset -= rx * dt * 2.6;
        cameraControl.pitchOffset = Math.min(L.pitchMax, Math.max(L.pitchMin, cameraControl.pitchOffset + ry * dt * 1.4));
        cameraControl.lastInput = performance.now();
      }

      // Botones: solo al pulsar (flanco). Mientras se asigna un botón nuevo, el juego no los recibe.
      if (controlsCapture.on) {
        gp.buttons.forEach((b, i) => (prev[i] = b.pressed));
        return;
      }
      gp.buttons.forEach((b, i) => {
        if (b.pressed && !prev[i]) {
          const code = keyFor(i);
          if (code) {
            if (code === "KeyR" && game.openPanel === null && !inputBlock.on) input.resetRequested = true;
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
