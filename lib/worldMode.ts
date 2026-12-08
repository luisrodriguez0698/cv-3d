import { create } from "zustand";

/** ¿Se está en el mundo de carreras (lib/arena) o en la isla? */
export const useWorldMode = create<{ arena: boolean }>(() => ({ arena: false }));
