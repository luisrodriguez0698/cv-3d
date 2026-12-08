"use client";

import { create } from "zustand";

/**
 * Ayuda de controles: abierta la primera vez; después recuerda si la dejaste abierta o plegada.
 */
const KEY = "cv3d:help:v2";

function initial(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
}

export const useHelpPanel = create<{ open: boolean }>(() => ({ open: initial() }));

export function setHelp(open: boolean) {
  useHelpPanel.setState({ open });
  try {
    localStorage.setItem(KEY, open ? "1" : "0");
  } catch {
    /* sin localStorage */
  }
}

export const toggleHelp = () => setHelp(!useHelpPanel.getState().open);
