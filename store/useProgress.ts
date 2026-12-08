import { create } from "zustand";
import type { ZoneId } from "@/lib/world";

/**
 * Progreso del visitante: misión guiada, coleccionables y logros.
 * Se guarda en localStorage para quien vuelva a visitar la isla.
 */

const KEY = "cv3d:progress:v1";

/** Orden de la misión "Recorre mi CV". Contacto es la meta final. */
export const MISSION: { zone: ZoneId; label: string }[] = [
  { zone: "proyectos", label: "Mira mis proyectos" },
  { zone: "experiencia", label: "Conoce mi experiencia" },
  { zone: "skills", label: "Descubre mis skills" },
  { zone: "trayectoria", label: "Recorre mi trayectoria" },
  { zone: "lab", label: "Entra al Laboratorio" },
  { zone: "contacto", label: "Llega a la meta: Contacto" },
];

export interface Achievement {
  id: string;
  icon: string;
  title: string;
  text: string;
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: "first-drift", icon: "🌀", title: "Primer derrape", text: "Derrapa 1.5 segundos seguidos" },
  { id: "speed", icon: "⚡", title: "Velocista", text: "Supera los 100 km/h" },
  { id: "air", icon: "🦅", title: "Despegue", text: "Vuela más de 1 segundo" },
  { id: "acrobat", icon: "🤸", title: "Acróbata", text: "Aterriza un giro de 360° o una vuelta completa en el aire" },
  { id: "lumberjack", icon: "🪓", title: "Leñador", text: "Derriba 10 árboles" },
  { id: "pyro", icon: "💥", title: "Pirotécnico", text: "Haz estallar 5 barriles" },
  { id: "phoenix", icon: "🔥", title: "Ave fénix", text: "Destruye el coche y vuelve a la vida" },
  { id: "curious", icon: "🧱", title: "Curioso", text: "Descubre 10 skills" },
  { id: "night-owl", icon: "🦉", title: "Noctámbulo", text: "Conduce de noche" },
  { id: "storm", icon: "⛈️", title: "Piloto de tormenta", text: "Conduce bajo la lluvia" },
  { id: "rally", icon: "🏁", title: "Piloto de rally", text: "Termina el rally contrarreloj hasta el mirador" },
  { id: "summit", icon: "🏔️", title: "Rey de la sierra", text: "Sube en la camioneta a la cumbre de la sierra" },
  { id: "oasis", icon: "🌴", title: "¡No era un espejismo!", text: "Cruza el desierto hasta el oasis" },
  { id: "mesa", icon: "🏜️", title: "Mesa del Águila", text: "Sube en 4x4 a la cima de la meseta del desierto" },
  { id: "lookout", icon: "🏔️", title: "Vista panorámica", text: "Sube en 4x4 al mirador de la montaña" },
  { id: "first-token", icon: "💾", title: "¡Encontraste uno!", text: "Recoge tu primer token </>" },
  { id: "collector", icon: "🏆", title: "Coleccionista", text: "Recoge los 10 tokens </>" },
  { id: "mission", icon: "🎓", title: "Reclutador estrella", text: "Completa la misión: recorre todo mi CV" },
];

export interface AchievementToast {
  key: number;
  achievement: Achievement;
}

interface Saved {
  visited: ZoneId[];
  tokens: number[];
  achievements: string[];
  missionDismissed: boolean;
}

function load(): Saved {
  const empty: Saved = { visited: [], tokens: [], achievements: [], missionDismissed: false };
  if (typeof window === "undefined") return empty;
  try {
    return { ...empty, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Saved>) };
  } catch {
    return empty;
  }
}

interface ProgressState extends Saved {
  hydrated: boolean;
  toasts: AchievementToast[];
  /** Se abre la pantalla de "¡CV completado!". */
  showCompletion: boolean;
  hydrate: () => void;
  visitZone: (z: ZoneId) => void;
  collectToken: (i: number) => boolean;
  unlock: (id: string) => void;
  setShowCompletion: (v: boolean) => void;
  dismissMission: (v: boolean) => void;
  reset: () => void;
}

let toastKey = 1;

const save = (s: Saved) => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ visited: s.visited, tokens: s.tokens, achievements: s.achievements, missionDismissed: s.missionDismissed }));
  } catch {
    /* sin localStorage */
  }
};

export const useProgress = create<ProgressState>()((set, get) => ({
  visited: [],
  tokens: [],
  achievements: [],
  missionDismissed: false,
  hydrated: false,
  toasts: [],
  showCompletion: false,

  hydrate: () => set({ ...load(), hydrated: true }),

  visitZone: (z) => {
    const s = get();
    if (s.visited.includes(z) || !MISSION.some((m) => m.zone === z)) return;
    const visited = [...s.visited, z];
    set({ visited });
    save({ ...get(), visited });
    if (MISSION.every((m) => visited.includes(m.zone))) {
      get().unlock("mission");
      set({ showCompletion: true });
    }
  },

  collectToken: (i) => {
    const s = get();
    if (s.tokens.includes(i)) return false;
    const tokens = [...s.tokens, i];
    set({ tokens });
    save({ ...get(), tokens });
    get().unlock("first-token");
    if (tokens.length >= 10) get().unlock("collector");
    return true;
  },

  unlock: (id) => {
    const s = get();
    if (!s.hydrated || s.achievements.includes(id)) return;
    const achievement = ACHIEVEMENTS.find((a) => a.id === id);
    if (!achievement) return;
    const achievements = [...s.achievements, id];
    const key = toastKey++;
    set({ achievements, toasts: [...s.toasts, { key, achievement }].slice(-3) });
    save({ ...get(), achievements });
    setTimeout(() => set((st) => ({ toasts: st.toasts.filter((t) => t.key !== key) })), 4200);
  },

  setShowCompletion: (showCompletion) => set({ showCompletion }),

  dismissMission: (missionDismissed) => {
    set({ missionDismissed });
    save({ ...get(), missionDismissed });
  },

  reset: () => {
    const empty: Saved = { visited: [], tokens: [], achievements: [], missionDismissed: false };
    set({ ...empty, showCompletion: false });
    save(empty);
  },
}));
