"use client";

import { TRACKS, leaveRace, raceClock, useRace } from "@/lib/race";
import { setVoiceVolume, useVoice, voicePeers } from "@/lib/voice";
import { useSettings } from "@/lib/settings";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { toggleHelp } from "@/lib/helpPanel";
import { requestRepair } from "@/lib/repair";
import HUD from "@/components/ui/HUD";
import LoadingScreen from "@/components/ui/LoadingScreen";
import Panel, { stepPanel } from "@/components/ui/Panel";
import TouchControls from "@/components/ui/TouchControls";
import { menuClosedAt, useMenu } from "@/components/ui/GameMenu";
import PauseMenu from "@/components/ui/PauseMenu";
import { pauseNav, usePause } from "@/lib/pause";
import DemoViewer from "@/components/ui/DemoViewer";
import MobileGate from "@/components/ui/MobileGate";
import Tutorial, { TUTORIAL_ID, closeTutorial, useFirstTimeTutorial } from "@/components/ui/Tutorial";
import { useGamepad } from "@/hooks/useGamepad";
import { useKeyboard } from "@/hooks/useKeyboard";
import { useGame, type Quality } from "@/store/useGame";
import { useWorld } from "@/store/useWorld";
import { carState } from "@/lib/carState";
import { remoteMotion } from "@/lib/carHits";
import * as worldLayout from "@/lib/world";
import * as zonesLayout from "@/lib/zones";
import * as terrain from "@/lib/terrain";
import { ensureCanvasFont } from "@/lib/canvasTexture";
import { cameraControl, recenterCamera, toggleCockpit } from "@/lib/cameraControl";
import { gameAudio } from "@/lib/audio";
import { cycleTimeOfDay, cycleUnderglow, toggleEngine, cycleDriveMode, shift, toggleBlinker, toggleHazards, toggleLights, toggleParkingBrake, cycleWipers, toggleTransmission, toggleRain } from "@/lib/vehicle";
import { useProgress } from "@/store/useProgress";
import { TOKENS } from "@/lib/tokens";
import { skidDebug, tunnelState } from "@/lib/fxState";
import { interactableById } from "@/lib/zones";
import { CompletionModal } from "@/components/ui/Progress";
import { resetTourRequest } from "@/components/ui/Intro";
import { useTour } from "@/store/useTour";
import { useRally } from "@/store/useRally";
import { wildlifeDebug } from "@/components/world/Wildlife";
import { drivetrain } from "@/lib/drivetrain";
import { trafficDebug } from "@/lib/traffic";
import { joinRoom, leaveRoom, normalizeCode, remote, useMP } from "@/lib/multiplayer";
import { arenaHazards, iceMode } from "@/lib/arena";

// El mundo 3D solo existe en el navegador (WebGL + WASM): sin SSR.
const Experience = dynamic(() => import("./Experience"), { ssr: false });

function detectQuality(): Quality {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  if (coarse || small) return "low";
  const cores = navigator.hardwareConcurrency ?? 4;
  return cores <= 4 ? "medium" : "high";
}

export default function DriveClient() {
  const [ready, setReady] = useState(false);

  // Ajustes: volúmenes y calidad gráfica fija (si no es automática).
  useEffect(() => {
    const apply = (st: ReturnType<typeof useSettings.getState>) => {
      gameAudio.setVolumes({ master: st.master, engine: st.engine, effects: st.effects, ambient: st.ambient, players: st.players });
      setVoiceVolume(st.voice);
      if (st.graphics !== "auto" && useGame.getState().quality !== st.graphics) useGame.getState().setQuality(st.graphics);
    };
    apply(useSettings.getState());
    return useSettings.subscribe(apply);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    resetTourRequest();
    useTour.getState().stop();
    useRally.getState().cancel();
    // La intro se omite en pruebas (?debug, salvo ?intro) o con ?nointro.
    const skipIntro = params.has("nointro") || (params.has("debug") && !params.has("intro"));
    useGame.setState({ intro: skipIntro ? "done" : "pending", quality: detectQuality(), phase: "loading", openPanel: null, photoMode: false, teleportTo: null, engineOn: true, engineReadyAt: 0, lightsOn: useGame.getState().timeOfDay === 2, hazards: false, blinker: 0, underglow: useGame.getState().timeOfDay === 2 ? 1 : 0, demo: null, demoReturnPanel: null, raining: false });
    // La fuente de los carteles debe estar cargada antes de dibujar las texturas.
    void ensureCanvasFont().then(() => setReady(true));
    // Multijugador: identidad guardada y, si el enlace trae ?sala=CODIGO, entrar directo.
    useMP.getState().hydrate();
    const sala = normalizeCode(params.get("sala") ?? "");
    if (sala.length >= 4) {
      joinRoom(sala);
      useMenu.getState().show("online");
    }
    // Herramientas de prueba: /drive?debug expone el estado en window.__cv.
    if (new URLSearchParams(window.location.search).has("debug")) {
      (window as unknown as { __cv: unknown }).__cv = { carState, useGame, useWorld, world: worldLayout, zones: zonesLayout, audio: gameAudio, terrain, progress: useProgress, tokens: TOKENS, skid: skidDebug, tour: useTour, rally: useRally, wildlife: wildlifeDebug, camera: cameraControl, drivetrain, traffic: trafficDebug, mp: useMP, remote, remoteMotion, race: useRace, leaveRace, raceClock, tracks: TRACKS, voice: useVoice, voicePeers, hazards: arenaHazards, pause: usePause, pauseNav, tunnel: tunnelState, ice: iceMode };
    }
  }, []);

  const onKey = useCallback((code: string) => {
    const game = useGame.getState();
    if (game.demo) return; // con una demo abierta, el teclado es de la demo
    // Menú de pausa abierto: todas las teclas son para navegarlo.
    if (usePause.getState().open) {
      pauseNav.handle?.(code);
      return;
    }
    // Esc / Start con el menú de juego abierto lo cierra (y no abre la pausa).
    if (code === "Escape" && (useMenu.getState().open || performance.now() - menuClosedAt.t < 200)) {
      useMenu.getState().hide();
      return;
    }
    // Enter abre el chat de la sala.
    const mp = useMP.getState();
    if (code === "Enter" && mp.status === "online" && !game.openPanel && !mp.panelOpen && !useMenu.getState().open) {
      mp.setChatOpen(true);
      return;
    }
    if (mp.panelOpen) return; // con el panel de la sala abierto, el teclado es suyo
    if (code === "KeyH") toggleHelp();
    if (code === "KeyY" && game.phase === "playing") requestRepair();
    if (code === "KeyC") recenterCamera();
    if (code === "KeyM") gameAudio.setMuted(!gameAudio.muted);
    if (code === "KeyI" && game.phase === "playing") toggleEngine();
    if (code === "KeyL" && game.phase === "playing") toggleLights();
    if (code === "KeyQ" && game.phase === "playing") toggleHazards();
    if (code === "KeyZ" && game.phase === "playing") toggleBlinker(1);
    if (code === "KeyX" && game.phase === "playing") toggleBlinker(-1);
    if (code === "Space" && game.phase === "playing" && !game.openPanel && !game.photoMode) toggleParkingBrake();
    if (code === "KeyO" && game.phase === "playing") cycleWipers();
    if (code === "KeyV" && game.phase === "playing" && !game.photoMode) toggleCockpit();
    if ((code === "ShiftLeft" || code === "ShiftRight") && game.phase === "playing" && !game.openPanel) shift(1);
    if (code === "KeyF" && game.phase === "playing" && !game.openPanel) shift(-1);
    if (code === "KeyG" && game.phase === "playing") cycleDriveMode();
    if (code === "KeyK" && game.phase === "playing") toggleTransmission();
    if (code === "KeyN" && game.phase === "playing") cycleTimeOfDay();
    if (code === "KeyU" && game.phase === "playing") cycleUnderglow();
    if (code === "KeyT" && game.phase === "playing") toggleRain();
    // Modo foto (P); Esc también sale.
    if (code === "KeyP" && game.phase === "playing" && game.intro !== "playing") {
      game.setPhotoMode(!game.photoMode);
      return;
    }
    if (game.photoMode) {
      if (code === "Escape") game.setPhotoMode(false);
      return;
    }
    if (game.openPanel === TUTORIAL_ID) {
      if (code === "KeyE" || code === "Escape" || code === "Enter") closeTutorial();
      return;
    }
    if (code === "Escape") {
      // Esc / Start sin nada abierto: menú de pausa.
      if (!game.openPanel && game.phase === "playing" && game.intro !== "playing") {
        usePause.getState().show();
        return;
      }
      game.setOpenPanel(null);
    }
    // Con el panel abierto, las flechas o A/D pasan al anterior / siguiente.
    if (game.openPanel) {
      if (code === "ArrowRight" || code === "KeyD") stepPanel(1);
      if (code === "ArrowLeft" || code === "KeyA") stepPanel(-1);
    }
    if (code === "KeyE") {
      if (game.openPanel) game.setOpenPanel(null);
      else if (game.nearby && game.phase === "playing") game.setOpenPanel(game.nearby);
    }
  }, []);
  useKeyboard(onKey);
  useGamepad(onKey);
  useFirstTimeTutorial();

  // Progreso: cargar lo guardado y marcar cada zona al abrir uno de sus paneles.
  useEffect(() => {
    useProgress.getState().hydrate();
    return useGame.subscribe((s, prev) => {
      if (s.openPanel && s.openPanel !== prev.openPanel) {
        const item = interactableById(s.openPanel);
        if (item) useProgress.getState().visitZone(item.zone);
      }
      // Al completar la misión, la pantalla final aparece cuando se cierra el panel actual.
      // (Durante el recorrido guiado se espera a que termine: lo abre useTour.stop.)
      if (s.openPanel === null && useProgress.getState().showCompletion && !useTour.getState().active) {
        useProgress.getState().setShowCompletion(false);
        useGame.getState().setOpenPanel("completion");
      }
    });
  }, []);

  // Pausar el sonido del juego mientras se ve una demo.
  const demoOpen = useGame((s) => s.demo !== null);
  useEffect(() => gameAudio.setPaused(demoOpen), [demoOpen]);

  // El navegador exige un gesto del usuario para reproducir audio.
  useEffect(() => {
    const unlock = () => gameAudio.start();
    window.addEventListener("keydown", unlock);
    window.addEventListener("pointerdown", unlock);
    return () => {
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("pointerdown", unlock);
      gameAudio.stop();
      leaveRoom();
    };
  }, []);

  return (
    <div className="game-root bg-ink">
      {ready && <Experience />}
      <HUD />
      <TouchControls />
      <Panel />
      <PauseMenu />
      <DemoViewer />
      <CompletionModal />
      <MobileGate />
      <Tutorial />
      <LoadingScreen />
    </div>
  );
}
