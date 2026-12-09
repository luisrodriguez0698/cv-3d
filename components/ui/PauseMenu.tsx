"use client";

import { useEffect, useRef, useState } from "react";
import { usePause, pauseNav } from "@/lib/pause";
import { isHost, leaveRace, restartRace, useRace } from "@/lib/race";
import { input } from "@/lib/input";
import { useMenu } from "@/components/ui/GameMenu";
import { toggleHelp } from "@/lib/helpPanel";
import { ACTIONS, KEY_RESERVED, PAD_RESERVED, controlsCapture, keyName, padName, useControls, type ActionId } from "@/lib/controls";
import { useGame } from "@/store/useGame";

interface Item {
  id: string;
  label: string;
  desc?: string;
  tone?: "primary" | "danger";
  run: () => void;
}

/** Menú de pausa: Esc / Start. Se maneja con ratón, teclado (flechas + Enter) o control (cruceta + A). */
export default function PauseMenu() {
  const open = usePause((s) => s.open);
  const view = usePause((s) => s.view);
  if (!open) return null;
  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-3 backdrop-blur-[3px]">
      {view === "main" ? <MainView /> : <ControlsView />}
    </div>
  );
}

/** Foco navegable con teclado / control: índice actual y manejador de teclas. */
function useNav(count: number, onKey: (code: string, i: number) => boolean | void) {
  const [i, setI] = useState(0);
  const ref = useRef({ i, count, onKey });
  ref.current = { i, count, onKey };
  useEffect(() => {
    pauseNav.handle = (code) => {
      const { i, count, onKey } = ref.current;
      if (onKey(code, i)) return;
      if (code === "ArrowUp" || code === "KeyW") setI((p) => (p - 1 + count) % count);
      if (code === "ArrowDown" || code === "KeyS") setI((p) => (p + 1) % count);
    };
    return () => {
      pauseNav.handle = null;
    };
  }, []);
  return [i, setI] as const;
}

const SELECT = new Set(["Enter", "Space", "KeyE"]);

function MainView() {
  const stage = useRace((s) => s.stage);
  const solo = useRace((s) => s.solo);
  const paused = useRace((s) => s.paused);
  const hide = usePause((s) => s.hide);
  const setView = usePause((s) => s.setView);
  const inRace = stage !== "off";
  const host = isHost();

  const items: Item[] = [{ id: "resume", label: "▶ Continuar", tone: "primary", run: () => hide() }];
  if (stage === "running")
    items.push({
      id: "cp",
      label: "📍 Volver al último checkpoint",
      run: () => {
        hide();
        input.resetRequested = true;
      },
    });
  if (!inRace)
    items.push({
      id: "flip",
      label: "🔧 Enderezar el carro",
      run: () => {
        hide();
        input.resetRequested = true;
      },
    });
  if (inRace && host && stage !== "lobby" && stage !== "vote")
    items.push({
      id: "restart",
      label: solo ? "🔄 Reiniciar contrarreloj" : "🔄 Reiniciar carrera (todos)",
      run: () => {
        hide(false);
        restartRace();
      },
    });
  if (!inRace)
    items.push({
      id: "play",
      label: "🎮 Jugar: carreras y garaje",
      run: () => {
        hide();
        useMenu.getState().show();
      },
    });
  items.push({ id: "controls", label: "🕹️ Controles", desc: "Cambia teclas y botones del control", run: () => setView("controls") });
  items.push({
    id: "settings",
    label: "⚙️ Ajustes",
    desc: "Sonido, gráficos y más",
    run: () => {
      hide();
      useMenu.getState().show("ajustes");
    },
  });
  items.push({
    id: "help",
    label: "❔ Ver todas las teclas",
    run: () => {
      hide();
      toggleHelp();
    },
  });
  if (inRace)
    items.push({
      id: "leave",
      label: solo ? "🚪 Salir de la contrarreloj" : host ? "🏁 Terminar la carrera para todos" : "🚪 Abandonar la carrera",
      tone: "danger",
      run: () => {
        hide(false);
        leaveRace();
      },
    });

  const [focus, setFocus] = useNav(items.length, (code, i) => {
    if (SELECT.has(code)) {
      items[i]?.run();
      return true;
    }
    if (code === "Escape") {
      hide();
      return true;
    }
  });

  const note =
    stage === "running"
      ? solo || host
        ? solo
          ? "El reloj está detenido."
          : "Pausaste la carrera para todos."
        : paused
          ? "El anfitrión pausó la carrera."
          : "Ojo: la carrera sigue corriendo (solo el anfitrión puede pausarla)."
      : null;

  return (
    <div className="flex max-h-full w-full max-w-sm flex-col rounded-3xl bg-cream/95 p-5 text-ink shadow-2xl [@media(max-height:480px)]:p-3">
      <p className="text-center font-display text-3xl font-bold [@media(max-height:480px)]:text-xl">⏸️ Pausa</p>
      {note && <p className="mt-1 text-center text-sm text-ink/60">{note}</p>}
      <div className="mt-4 flex min-h-0 flex-col gap-1.5 overflow-y-auto [@media(max-height:480px)]:mt-2">
        {items.map((it, i) => (
          <button
            key={it.id}
            type="button"
            onMouseMove={() => setFocus(i)}
            onClick={it.run}
            className={`rounded-2xl px-4 py-2.5 text-left font-bold transition [@media(max-height:480px)]:py-1.5 ${
              it.tone === "primary" ? "bg-coral text-white" : it.tone === "danger" ? "bg-ink/10 text-red-700" : "bg-ink/10"
            } ${focus === i ? "scale-[1.02] ring-4 ring-ink/70" : ""}`}
          >
            {it.label}
            {it.desc && <span className="block text-xs font-semibold opacity-60 [@media(max-height:480px)]:hidden">{it.desc}</span>}
          </button>
        ))}
      </div>
      <p className="mt-3 text-center text-[11px] font-semibold text-ink/50 [@media(max-height:480px)]:hidden">
        ↑↓ o cruceta para moverte · Enter / Ⓐ para elegir · Esc / Start para volver
      </p>
    </div>
  );
}

type Capture = { id: ActionId; kind: "key" | "pad" } | null;

function ControlsView() {
  const keys = useControls((s) => s.keys);
  const pad = useControls((s) => s.pad);
  const vibration = useControls((s) => s.vibration);
  const invertY = useControls((s) => s.invertY);
  const ctl = useControls.getState();
  const gamepad = useGame((s) => s.gamepad);
  const setView = usePause((s) => s.setView);
  const [col, setCol] = useState<0 | 1>(gamepad ? 1 : 0);
  const [capture, setCapture] = useState<Capture>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Filas: acciones + vibración + invertir cámara + restablecer + volver.
  const extra = [
    { id: "vib", label: `📳 Vibración del control: ${vibration ? "Sí" : "No"}`, run: () => ctl.set({ vibration: !vibration }) },
    { id: "inv", label: `↕️ Invertir cámara (stick derecho): ${invertY ? "Sí" : "No"}`, run: () => ctl.set({ invertY: !invertY }) },
    { id: "reset", label: "♻️ Restablecer controles", run: () => ctl.reset() },
    { id: "back", label: "← Volver", run: () => setView("main") },
  ];
  const rows = ACTIONS.length + extra.length;

  const [focus, setFocus] = useNav(rows, (code, i) => {
    if (capture) return true;
    if (code === "Escape") {
      setView("main");
      return true;
    }
    if (code === "ArrowLeft" || code === "KeyA") {
      setCol(0);
      return true;
    }
    if (code === "ArrowRight" || code === "KeyD") {
      setCol(1);
      return true;
    }
    if (SELECT.has(code)) {
      if (i < ACTIONS.length) {
        const id = ACTIONS[i]!.id;
        const fixedPad = id === "gas" || id === "brake" || id === "left" || id === "right";
        setCapture({ id, kind: col === 0 || fixedPad ? "key" : "pad" });
      }
      else extra[i - ACTIONS.length]!.run();
      return true;
    }
  });

  // Mantener la fila con foco a la vista.
  useEffect(() => {
    listRef.current?.querySelector(`[data-row="${focus}"]`)?.scrollIntoView({ block: "nearest" });
  }, [focus]);

  // Esperando la nueva tecla o botón.
  useEffect(() => {
    if (!capture) return;
    controlsCapture.on = true;
    const done = () => {
      controlsCapture.on = false;
      setCapture(null);
    };
    if (capture.kind === "key") {
      const onKey = (e: KeyboardEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.code === "Escape") return done();
        if (KEY_RESERVED.has(e.code)) return;
        useControls.getState().setKey(capture.id, e.code);
        done();
      };
      window.addEventListener("keydown", onKey, true);
      return () => {
        window.removeEventListener("keydown", onKey, true);
        controlsCapture.on = false;
      };
    }
    // Control: primero se espera a que se suelte todo (el Ⓐ con el que se eligió) y luego el siguiente botón.
    let raf = 0;
    let armed = false;
    const onEsc = (e: KeyboardEvent) => e.code === "Escape" && done();
    window.addEventListener("keydown", onEsc, true);
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const gp = [...(navigator.getGamepads?.() ?? [])].find((p): p is Gamepad => !!p && p.connected);
      if (!gp) return;
      const pressed = gp.buttons.findIndex((b) => b.pressed);
      if (!armed) {
        armed = pressed < 0;
        return;
      }
      if (pressed < 0) return;
      if (pressed === 9) return done(); // Start cancela
      if (PAD_RESERVED.has(pressed)) return;
      useControls.getState().setPad(capture.id, pressed);
      done();
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onEsc, true);
      controlsCapture.on = false;
    };
  }, [capture]);

  const cell = (i: number, c: 0 | 1, id: ActionId) => {
    const waiting = capture?.id === id && capture.kind === (c === 0 ? "key" : "pad");
    const text = waiting ? (c === 0 ? "Pulsa una tecla…" : "Pulsa un botón…") : c === 0 ? keyName(keys[id]) : padName(pad[id]);
    return (
      <button
        type="button"
        onMouseMove={() => {
          setFocus(i);
          setCol(c);
        }}
        onClick={() => setCapture({ id, kind: c === 0 ? "key" : "pad" })}
        className={`min-w-0 truncate rounded-lg px-2 py-1 text-center text-sm font-bold ${
          waiting ? "animate-pulse bg-coral text-white" : "bg-white text-ink shadow-sm"
        } ${focus === i && col === c && !waiting ? "ring-4 ring-ink/70" : ""}`}
      >
        {text}
      </button>
    );
  };

  return (
    <div className="flex max-h-full w-full max-w-lg flex-col rounded-3xl bg-cream/95 p-5 text-ink shadow-2xl [@media(max-height:480px)]:p-3">
      <p className="text-center font-display text-2xl font-bold [@media(max-height:480px)]:text-lg">🕹️ Controles</p>
      <p className="mt-1 text-center text-xs text-ink/60 [@media(max-height:480px)]:hidden">
        Elige una casilla y pulsa la tecla o el botón nuevo (Esc / Start cancela). Si ya lo usaba otra acción, se intercambian.
      </p>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_5.5rem_5.5rem] gap-x-2 px-1 text-[11px] font-bold tracking-wide text-ink/50 uppercase">
        <span>Acción</span>
        <span className="text-center">⌨️ Teclado</span>
        <span className="text-center">🎮 Control</span>
      </div>
      <div ref={listRef} className="mt-1 flex min-h-0 flex-col gap-1 overflow-y-auto pr-1">
        {ACTIONS.map((a, i) => (
          <div
            key={a.id}
            data-row={i}
            className={`grid grid-cols-[minmax(0,1fr)_5.5rem_5.5rem] items-center gap-x-2 rounded-xl px-1 py-0.5 ${focus === i ? "bg-ink/10" : ""}`}
          >
            <span className="min-w-0 text-sm font-semibold">
              {a.label}
              {a.hint && <span className="block text-[11px] font-medium text-ink/50">{a.hint}</span>}
            </span>
            {cell(i, 0, a.id)}
            {a.id === "gas" || a.id === "brake" ? (
              <span className="text-center text-xs font-bold text-ink/50">{a.id === "gas" ? "RT" : "LT"}</span>
            ) : a.id === "left" || a.id === "right" ? (
              <span className="text-center text-xs font-bold text-ink/50">Stick izq.</span>
            ) : (
              cell(i, 1, a.id)
            )}
          </div>
        ))}
        <p className="mt-1 rounded-xl bg-ink/5 px-3 py-2 text-xs text-ink/60">
          🎮 Fijos: RT/LT acelerar y frenar · stick izquierdo dirección (en el aire ladea e inclina) · stick derecho cámara · Start este menú.
        </p>
        {extra.map((x, k) => {
          const i = ACTIONS.length + k;
          return (
            <button
              key={x.id}
              data-row={i}
              type="button"
              onMouseMove={() => setFocus(i)}
              onClick={x.run}
              className={`rounded-xl px-3 py-2 text-left text-sm font-bold ${x.id === "back" ? "bg-coral text-white" : "bg-ink/10"} ${focus === i ? "ring-4 ring-ink/70" : ""}`}
            >
              {x.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
