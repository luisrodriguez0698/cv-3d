"use client";

import { useEffect } from "react";
import { input, inputBlock, keys } from "@/lib/input";
import { canonKey, controlsCapture } from "@/lib/controls";

const BLOCK_DEFAULT = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"]);

/**
 * Escucha el teclado y alimenta el estado de entrada compartido. Cada tecla física se traduce a la
 * tecla "canónica" según la configuración de controles del jugador.
 */
export function useKeyboard(onKey?: (code: string) => void) {
  useEffect(() => {
    // Lo que se tradujo al pulsar (si se cambia la configuración con la tecla pulsada, se suelta bien).
    const held = new Map<string, string>();
    const down = (e: KeyboardEvent) => {
      // No capturar teclas mientras se escribe en un campo.
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (controlsCapture.on) return;
      const code = canonKey(e.code);
      if (BLOCK_DEFAULT.has(e.code) || (code && BLOCK_DEFAULT.has(code))) e.preventDefault();
      if (!code) return;
      if (!e.repeat) {
        if (code === "KeyR" && !inputBlock.on) input.resetRequested = true;
        onKey?.(code);
      }
      held.set(e.code, code);
      keys.add(code);
    };
    const up = (e: KeyboardEvent) => {
      const code = held.get(e.code) ?? canonKey(e.code);
      held.delete(e.code);
      if (code) keys.delete(code);
    };
    const clear = () => {
      held.clear();
      keys.clear();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
      keys.clear();
    };
  }, [onKey]);
}
