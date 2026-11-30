"use client";

import { useEffect } from "react";
import { input, keys } from "@/lib/input";

const BLOCK_DEFAULT = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"]);

/** Escucha el teclado y alimenta el estado de entrada compartido. */
export function useKeyboard(onKey?: (code: string) => void) {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      // No capturar teclas mientras se escribe en un campo.
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (BLOCK_DEFAULT.has(e.code)) e.preventDefault();
      if (!e.repeat) {
        if (e.code === "KeyR") input.resetRequested = true;
        onKey?.(e.code);
      }
      keys.add(e.code);
    };
    const up = (e: KeyboardEvent) => keys.delete(e.code);
    const clear = () => keys.clear();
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
