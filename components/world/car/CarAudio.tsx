"use client";

import { useFrame } from "@react-three/fiber";
import { gameAudio } from "@/lib/audio";
import { carState } from "@/lib/carState";
import { hornPressed, input } from "@/lib/input";
import { useGame } from "@/store/useGame";
import { envState } from "@/lib/environment";
import { isOnRoad } from "@/lib/world";
import { drivetrain } from "@/lib/drivetrain";
import { cameraControl } from "@/lib/cameraControl";

/** Alimenta el sintetizador con el estado del coche en cada frame. */
export default function CarAudio() {
  useFrame(() => {
    const game = useGame.getState();
    // Desde el asiento se oye "con las ventanas cerradas"; los cristales rotos dejan entrar el ruido.
    const inside = cameraControl.mode === "cockpit" && !game.photoMode && game.intro !== "playing" && !carState.destroyed;
    gameAudio.update({
      speed: carState.speed,
      throttle: input.throttle,
      drifting: carState.drifting,
      grounded: carState.grounded,
      destroyed: carState.destroyed,
      horn: hornPressed(),
      paused: useGame.getState().openPanel !== null,
      engineOn: useGame.getState().engineOn,
      rain: envState.rain,
      offRoad: !isOnRoad(carState.position.x, carState.position.z) || carState.mud > 0.2,
      rpm: drivetrain.rpm,
      lug: drivetrain.lug,
      cabin: inside ? 1 - carState.glassBroken * 0.8 : 0,
    });
  });
  return null;
}
