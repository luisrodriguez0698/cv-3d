"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { CanvasTexture, Color, PerspectiveCamera, Vector4, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, SRGBColorSpace, Vector3 } from "three";
import { carState, MAX_HEALTH } from "@/lib/carState";
import { cameraControl, cockpitAnchor } from "@/lib/cameraControl";
import { gameAudio } from "@/lib/audio";
import { drivetrain, gearLabel } from "@/lib/drivetrain";
import { useGame } from "@/store/useGame";
import type { CarMaterials } from "./CarModel";
import { mirrors, renderMirrors, setMirrorsVisible, warmMirrors } from "./mirrors";

/**
 * Interior de la camioneta: tablero con velocímetro y tacómetro de aguja, testigos,
 * volante que gira con la dirección (las manos solo se ven desde fuera), asientos, palanca de
 * cambios, freno de mano y retrovisor que refleja de verdad. El conductor va del lado +X (su izquierda).
 */

const FONT = "'Fredoka', 'Outfit', system-ui, sans-serif";
/** Lado del conductor. */
const DX = 0.42;
/** Volante: centro, inclinación (rad) y radio. */
const WHEEL_C = new Vector3(DX, 0.98, 0.25);
const WHEEL_TILT = 0.5;
const WHEEL_R = 0.19;
/** Giro máximo del volante (rad) con la dirección a tope. */
const WHEEL_TURN = 2.3;
/** Ojos del conductor (cámara interior). */
export const EYE: [number, number, number] = [DX, 1.26, -0.12];
const SHOULDERS: [number, number, number][] = [
  [DX + 0.2, 1.0, -0.38],
  [DX - 0.2, 1.0, -0.38],
];
/** Las manos acompañan al volante hasta este ángulo; más allá el aro "resbala" entre ellas. */
const HAND_TURN = 0.8;
/** Esfera de 270°: de -135° (mínimo, abajo a la izquierda) a +135°. */
const SWEEP = (Math.PI * 3) / 2;

function canvas(size: number) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  return [c, c.getContext("2d")!] as const;
}

function toTexture(c: HTMLCanvasElement) {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Carátula de un reloj: marcas cada `step` y números cada `labelEvery` marcas. */
function dialTexture(max: number, step: number, labelEvery: number, unit: string, redFrom?: number) {
  const [c, g] = canvas(256);
  const cx = 128;
  g.fillStyle = "#0d0d10";
  g.beginPath();
  g.arc(cx, cx, 126, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "#c9ccd4";
  g.lineWidth = 5;
  g.beginPath();
  g.arc(cx, cx, 122, 0, Math.PI * 2);
  g.stroke();
  const ang = (v: number) => -SWEEP / 2 + (v / max) * SWEEP;
  if (redFrom !== undefined) {
    g.strokeStyle = "#e0303a";
    g.lineWidth = 12;
    g.beginPath();
    g.arc(cx, cx, 104, ang(redFrom) - Math.PI / 2, ang(max) - Math.PI / 2);
    g.stroke();
  }
  const n = Math.round(max / step);
  for (let i = 0; i <= n; i++) {
    const a = ang(i * step);
    const major = i % labelEvery === 0;
    const r0 = major ? 92 : 100;
    g.strokeStyle = "#f2f2f2";
    g.lineWidth = major ? 4 : 2;
    g.beginPath();
    g.moveTo(cx + Math.sin(a) * r0, cx - Math.cos(a) * r0);
    g.lineTo(cx + Math.sin(a) * 112, cx - Math.cos(a) * 112);
    g.stroke();
    if (major) {
      g.fillStyle = "#f2f2f2";
      g.font = `600 26px ${FONT}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(String(Math.round(i * step * (unit === "x1000" ? 0.001 : 1))), cx + Math.sin(a) * 70, cx - Math.cos(a) * 70);
    }
  }
  g.fillStyle = "#9aa0aa";
  g.font = `500 20px ${FONT}`;
  g.textAlign = "center";
  g.fillText(unit === "x1000" ? "RPM x1000" : unit, cx, cx + 62);
  return toTexture(c);
}

type Icon = "left" | "right" | "lights" | "brake" | "4x4" | "engine";

/** Icono de testigo (se dibuja en blanco/color y se atenúa con el color del material). */
function iconTexture(icon: Icon) {
  const [c, g] = canvas(64);
  const color = icon === "left" || icon === "right" ? "#38ff6a" : icon === "lights" ? "#4aa8ff" : icon === "brake" ? "#ff3a3a" : "#ffb020";
  g.fillStyle = color;
  g.strokeStyle = color;
  g.lineWidth = 5;
  g.textAlign = "center";
  g.textBaseline = "middle";
  if (icon === "left" || icon === "right") {
    const s = icon === "left" ? -1 : 1;
    g.beginPath();
    g.moveTo(32 + s * 26, 32);
    g.lineTo(32 + s * 4, 12);
    g.lineTo(32 + s * 4, 24);
    g.lineTo(32 - s * 22, 24);
    g.lineTo(32 - s * 22, 40);
    g.lineTo(32 + s * 4, 40);
    g.lineTo(32 + s * 4, 52);
    g.closePath();
    g.fill();
  } else if (icon === "lights") {
    g.beginPath();
    g.arc(26, 32, 16, -Math.PI / 2, Math.PI / 2, true);
    g.closePath();
    g.fill();
    for (const y of [20, 32, 44]) {
      g.beginPath();
      g.moveTo(34, y);
      g.lineTo(58, y);
      g.stroke();
    }
  } else if (icon === "brake") {
    g.beginPath();
    g.arc(32, 32, 24, 0, Math.PI * 2);
    g.stroke();
    g.font = `700 30px ${FONT}`;
    g.fillText("P", 32, 34);
  } else if (icon === "4x4") {
    g.font = `700 24px ${FONT}`;
    g.fillText("4x4", 32, 34);
  } else {
    g.beginPath();
    g.moveTo(32, 8);
    g.lineTo(58, 54);
    g.lineTo(6, 54);
    g.closePath();
    g.stroke();
    g.font = `700 30px ${FONT}`;
    g.fillText("!", 32, 38);
  }
  return toTexture(c);
}

const OFF = new Color("#262626");
const ON = new Color("#ffffff");

/** Pantallita de la marcha: se redibuja solo cuando cambia. */
function useGearDisplay() {
  return useMemo(() => {
    const [c, g] = canvas(64);
    const tex = toTexture(c);
    let last = "";
    const draw = (label: string) => {
      if (label === last) return;
      last = label;
      g.fillStyle = "#0d0d10";
      g.fillRect(0, 0, 64, 64);
      g.fillStyle = label === "R" ? "#ff5a5a" : "#ffd27a";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = `700 ${label.length > 1 ? 30 : 40}px ${FONT}`;
      g.fillText(label, 32, 34);
      tex.needsUpdate = true;
    };
    draw("P");
    return { tex, draw };
  }, []);
}

/** Testigo de tracción: "4H" / "4L" en ámbar (apagado en 2H). */
function useModeIcon() {
  return useMemo(() => {
    const [c, g] = canvas(64);
    const tex = toTexture(c);
    let last = "";
    const draw = (label: string) => {
      if (label === last) return;
      last = label;
      g.clearRect(0, 0, 64, 64);
      g.fillStyle = "#ffb020";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = `700 30px ${FONT}`;
      g.fillText(label === "2H" ? "4x4" : label, 32, 34);
      tex.needsUpdate = true;
    };
    draw("4H");
    return { tex, draw };
  }, []);
}

const rod = new CylinderGeometry(1, 1, 1, 8);
const _Y = new Vector3(0, 1, 0);
const _a = new Vector3();
const _b = new Vector3();
const _d = new Vector3();
const _e = new Vector3();

function stretch(o: Mesh, a: Vector3, b: Vector3, r: number) {
  _d.subVectors(b, a);
  const len = Math.max(0.01, _d.length());
  o.position.addVectors(a, b).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(_Y, _d.divideScalar(len));
  o.scale.set(r, len, r);
}

export default function CarInterior({ m, rearSeat = true }: { m: CarMaterials; rearSeat?: boolean }) {
  const wheelSpin = useRef<Group>(null);
  const needleSpeed = useRef<Group>(null);
  const needleRpm = useRef<Group>(null);
  const handbrake = useRef<Group>(null);
  const lever = useRef<Group>(null);
  const driver = useRef<Group>(null);
  const fine = useRef<Group>(null);
  const hands = useRef<Group>(null);
  const arms = useRef<(Mesh | null)[]>([]);
  const gloves = useRef<(Mesh | null)[]>([]);
  const gear = useGearDisplay();
  const mode = useModeIcon();

  const mats = useMemo(
    () => ({
      dials: { speed: dialTexture(140, 10, 2, "km/h"), rpm: dialTexture(7000, 500, 2, "x1000", 5500) },
      needle: new MeshBasicMaterial({ color: "#ff6a1a", toneMapped: false }),
      tell: Object.fromEntries((["left", "right", "lights", "brake", "4x4", "engine"] as Icon[]).map((i) => [i, new MeshBasicMaterial({ map: i === "4x4" ? mode.tex : iconTexture(i), transparent: true, color: OFF, toneMapped: false })])) as Record<Icon, MeshBasicMaterial>,
      gear: new MeshBasicMaterial({ map: gear.tex, toneMapped: false }),
      glove: new MeshStandardMaterial({ color: "#2b2320", roughness: 0.8 }),
      sleeve: new MeshStandardMaterial({ color: "#35577a", roughness: 0.85 }),
      helmet: new MeshStandardMaterial({ color: "#f2efe8", roughness: 0.35 }),
      visor: new MeshStandardMaterial({ color: "#14161c", roughness: 0.1, metalness: 0.6 }),
      wheel: new MeshStandardMaterial({ color: "#1d1c20", roughness: 0.6 }),
    }),
    [gear.tex, mode.tex],
  );

  // Precompilar los materiales de la vista interior (cabina fina y espejos) al cargar: si no, se
  // compilan la primera vez que cambias de cámara y el juego se traba un momento.
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  // Al cambiar la calidad cambia el número de luces y hay que volver a preparar los materiales.
  const quality = useGame((s) => s.quality);
  useEffect(() => {
    const id = setTimeout(() => {
      const f = fine.current;
      const prev = f?.visible;
      if (f) f.visible = true;
      setMirrorsVisible(false);
      // Variantes que usan los espejos (se dibujan a una textura, con otros ajustes de color).
      warmMirrors(gl, scene);
      setMirrorsVisible(true);
      // Un cuadro "de prueba" desde el asiento, en 1 píxel: compila lo que solo se ve desde dentro.
      const cam = (camera as PerspectiveCamera).clone();
      cockpitAnchor.updateWorldMatrix(true, false);
      cockpitAnchor.matrixWorld.decompose(cam.position, cam.quaternion, cam.scale);
      cam.scale.set(1, 1, 1);
      cam.updateMatrixWorld();
      const vp = new Vector4();
      gl.getViewport(vp);
      const prevAuto = gl.autoClear;
      gl.setViewport(0, 0, 1, 1);
      gl.render(scene, cam);
      gl.setViewport(vp);
      gl.autoClear = prevAuto;
      if (f && prev !== undefined) f.visible = prev;
      setMirrorsVisible(cameraControl.mode === "cockpit");
    }, 1500);
    return () => clearTimeout(id);
  }, [gl, scene, camera, quality]);

  useFrame((state) => {
    const cockpit = cameraControl.mode === "cockpit" && !useGame.getState().photoMode;
    const game = useGame.getState();
    // En el móvil (calidad baja) los detalles finos solo se dibujan desde dentro.
    if (fine.current) fine.current.visible = cockpit || game.quality !== "low";
    if (driver.current) driver.current.visible = !cockpit;
    if (hands.current) hands.current.visible = !cockpit;
    renderMirrors(state.gl, state.scene, cockpit && !carState.destroyed, game.quality === "low");

    // Volante y manos.
    const turn = -carState.steer * WHEEL_TURN;
    if (wheelSpin.current) wheelSpin.current.rotation.z = turn;
    const ct = Math.cos(WHEEL_TILT);
    const st = Math.sin(WHEEL_TILT);
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? 1 : -1;
      // Mano sobre el aro (a las 9 y a las 3), girada con el volante y luego inclinada.
      const ht = Math.max(-HAND_TURN, Math.min(HAND_TURN, turn));
      const lx = side * WHEEL_R * Math.cos(ht);
      const ly = side * WHEEL_R * Math.sin(ht);
      _b.set(WHEEL_C.x + lx, WHEEL_C.y + ly * ct, WHEEL_C.z + ly * st);
      const glove = gloves.current[i];
      if (glove) {
        glove.position.copy(_b);
        glove.rotation.set(WHEEL_TILT, 0, ht);
      }
      _a.set(...SHOULDERS[i]!);
      // Codo: a medio camino, más bajo y hacia fuera.
      _d.addVectors(_a, _b).multiplyScalar(0.5);
      _d.x += side * 0.08;
      _d.y -= 0.06;
      const elbow = _e.copy(_d);
      const upper = arms.current[i * 2];
      const fore = arms.current[i * 2 + 1];
      if (upper) stretch(upper, _a, elbow, 0.034);
      if (fore) stretch(fore, elbow, _b, 0.027);
    }

    // Agujas.
    const kmh = Math.abs(carState.speed) * 3.6;
    if (needleSpeed.current) needleSpeed.current.rotation.z = SWEEP / 2 - Math.min(1, kmh / 140) * SWEEP;
    if (needleRpm.current) needleRpm.current.rotation.z = SWEEP / 2 - Math.min(1, gameAudio.rpm) * SWEEP;

    // Freno de mano: la palanca sube al echarlo.
    if (handbrake.current) handbrake.current.rotation.x += ((carState.handbrake ? 0.55 : 0.08) - handbrake.current.rotation.x) * 0.3;

    // Palanca: patrón en H en la estándar (1ª arriba a la izquierda… R abajo a la derecha); en D atrás.
    if (lever.current) {
      const g = drivetrain.gear;
      let fx = -0.22;
      let side = 0;
      if (game.transmission === "manual" || g < 0) {
        const col = g < 0 ? 2 : Math.floor((g - 1) / 2);
        side = (1 - col) * 0.22; // +X = izquierda del conductor
        fx = g < 0 ? -0.25 : g % 2 === 1 ? 0.25 : -0.25;
      }
      const r = lever.current.rotation;
      r.x += (fx - r.x) * 0.35;
      r.z += (-side - r.z) * 0.35;
    }

    // Testigos y marcha.
    const t = mats.tell;
    t.left.color.copy(m.blinkL.emissiveIntensity > 1 ? ON : OFF);
    t.right.color.copy(m.blinkR.emissiveIntensity > 1 ? ON : OFF);
    t.lights.color.copy(game.lightsOn && !carState.destroyed ? ON : OFF);
    t.brake.color.copy(carState.handbrake ? ON : OFF);
    t["4x4"].color.copy(game.engineOn && game.driveMode !== "2H" ? ON : OFF);
    t.engine.color.copy(!game.engineOn || carState.health < MAX_HEALTH * 0.35 ? ON : OFF);
    gear.draw(gearLabel(game.transmission, game.engineOn));
    mode.draw(game.driveMode);
  });

  return (
    <group>
      <primitive object={cockpitAnchor} position={EYE} />
      {/* Cámara del retrovisor: detrás de la cabina, para ver el camino y no los asientos */}
      <primitive object={mirrors.center.anchor} position={[0, 1.48, -2.1]} rotation-x={-0.07} />

      {/* Piso alfombrado */}
      <mesh position={[0, 0.748, -0.62]} material={m.dash}>
        <boxGeometry args={[1.66, 0.01, 2.56]} />
      </mesh>

      {/* Tablero */}
      <mesh position={[0, 0.85, 0.56]} material={m.dash}>
        <boxGeometry args={[1.68, 0.2, 0.22]} />
      </mesh>
      <mesh position={[0, 0.955, 0.57]} rotation-x={0.12} material={m.dash}>
        <boxGeometry args={[1.68, 0.035, 0.26]} />
      </mesh>
      {/* Guantera y rejillas */}
      <mesh position={[-DX, 0.86, 0.448]} material={m.trim}>
        <boxGeometry args={[0.36, 0.1, 0.01]} />
      </mesh>
      {[-0.08, 0.08].map((x) => (
        <mesh key={x} position={[x, 0.91, 0.448]} material={m.trim}>
          <boxGeometry args={[0.12, 0.05, 0.01]} />
        </mesh>
      ))}
      {/* Consola central y palanca de cambios */}
      <mesh position={[0, 0.79, 0.12]} material={m.dash}>
        <boxGeometry args={[0.22, 0.09, 0.56]} />
      </mesh>
      <mesh position={[0, 0.85, 0.3]} material={m.trim}>
        <boxGeometry args={[0.08, 0.04, 0.08]} />
      </mesh>
      <group ref={lever} position={[0, 0.86, 0.3]}>
        <mesh position={[0, 0.07, 0]} material={m.chrome}>
          <cylinderGeometry args={[0.01, 0.012, 0.14, 6]} />
        </mesh>
        <mesh position={[0, 0.14, 0]} material={m.trim}>
          <sphereGeometry args={[0.026, 10, 8]} />
        </mesh>
      </group>
      {/* Freno de mano (lado del conductor) */}
      <group ref={handbrake} position={[0.15, 0.84, 0.02]}>
        <mesh position={[0, 0, -0.1]} material={m.steel}>
          <boxGeometry args={[0.025, 0.025, 0.2]} />
        </mesh>
        <mesh position={[0, 0, -0.2]} material={m.red}>
          <boxGeometry args={[0.03, 0.03, 0.05]} />
        </mesh>
      </group>

      {/* Asientos delanteros y banca trasera */}
      {[DX, -DX].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <mesh position={[0, 0.8, -0.27]} material={m.seat} castShadow>
            <boxGeometry args={[0.44, 0.09, 0.46]} />
          </mesh>
          <mesh position={[0, 1.05, -0.52]} rotation-x={-0.15} material={m.seat} castShadow>
            <boxGeometry args={[0.44, 0.44, 0.08]} />
          </mesh>
          <mesh position={[0, 1.3, -0.57]} rotation-x={-0.15} material={m.seat}>
            <boxGeometry args={[0.24, 0.09, 0.07]} />
          </mesh>
        </group>
      ))}
      {rearSeat && (
        <>
          <mesh position={[0, 0.8, -1.15]} material={m.seat} castShadow>
            <boxGeometry args={[1.4, 0.09, 0.42]} />
          </mesh>
          <mesh position={[0, 1.02, -1.4]} rotation-x={-0.12} material={m.seat} castShadow>
            <boxGeometry args={[1.4, 0.4, 0.08]} />
          </mesh>
        </>
      )}

      {/* Volante: columna, aro, rayos y centro (gira con la dirección) */}
      <group position={WHEEL_C} rotation-x={WHEEL_TILT}>
        <mesh position={[0, 0, 0.12]} rotation-x={Math.PI / 2} material={m.trim}>
          <cylinderGeometry args={[0.028, 0.04, 0.24, 8]} />
        </mesh>
        <group ref={wheelSpin}>
          <mesh material={mats.wheel}>
            <torusGeometry args={[WHEEL_R, 0.021, 10, 36]} />
          </mesh>
          {[0, Math.PI / 2, -Math.PI / 2].map((a) => (
            <mesh key={a} position={[Math.cos(a - Math.PI / 2) * WHEEL_R * 0.5, Math.sin(a - Math.PI / 2) * WHEEL_R * 0.5, 0.005]} rotation-z={a} material={m.steel}>
              <boxGeometry args={[0.026, WHEEL_R, 0.014]} />
            </mesh>
          ))}
          <mesh position={[0, 0, -0.01]} rotation-x={Math.PI / 2} material={mats.wheel}>
            <cylinderGeometry args={[0.055, 0.06, 0.045, 14]} />
          </mesh>
        </group>
      </group>
      {/* Guantes sobre el aro y brazos (hombro → codo → mano); ocultos en la vista interior */}
      <group ref={hands}>
      {[0, 1].map((i) => (
        <mesh key={i} ref={(el) => void (gloves.current[i] = el)} material={mats.glove}>
          <boxGeometry args={[0.05, 0.085, 0.055]} />
        </mesh>
      ))}
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} ref={(el) => void (arms.current[i] = el)} geometry={rod} material={mats.sleeve} />
      ))}
      </group>

      {/* Conductor (se oculta en la vista interior): torso y casco */}
      <group ref={driver}>
        <mesh position={[DX, 0.99, -0.34]} material={mats.sleeve} castShadow>
          <boxGeometry args={[0.36, 0.34, 0.2]} />
        </mesh>
        <mesh position={[DX, 1.235, -0.31]} material={mats.helmet} castShadow>
          <sphereGeometry args={[0.095, 14, 10]} />
        </mesh>
        <mesh position={[DX, 1.235, -0.24]} rotation-x={Math.PI / 2} material={mats.visor}>
          <cylinderGeometry args={[0.07, 0.07, 0.06, 12, 1, false, -Math.PI / 2, Math.PI]} />
        </mesh>
      </group>

      <group ref={fine}>
        {/* Cuadro de instrumentos (mirando al conductor: grupo girado 180°, +X local = derecha del conductor) */}
        <group position={[DX, 1.0, 0.425]} rotation-y={Math.PI}>
          <mesh position={[0, 0.005, -0.012]} material={m.trim}>
            <boxGeometry args={[0.34, 0.17, 0.02]} />
          </mesh>
          {(
            [
              [-0.095, mats.dials.rpm, needleRpm],
              [0.095, mats.dials.speed, needleSpeed],
            ] as const
          ).map(([x, tex, ref]) => (
            <group key={x} position={[x, -0.005, 0]}>
              <mesh>
                <circleGeometry args={[0.06, 28]} />
                <meshBasicMaterial map={tex} toneMapped={false} />
              </mesh>
              <group ref={ref} position={[0, 0, 0.003]}>
                <mesh position={[0, 0.024, 0]} material={mats.needle}>
                  <boxGeometry args={[0.004, 0.048, 0.002]} />
                </mesh>
              </group>
              <mesh position={[0, 0, 0.005]} material={m.chrome}>
                <circleGeometry args={[0.008, 10]} />
              </mesh>
            </group>
          ))}
          {/* Marcha: arriba al centro, para que el volante no la tape */}
          <mesh position={[0, 0.042, 0.002]} material={mats.gear}>
            <planeGeometry args={[0.05, 0.05]} />
          </mesh>
          {/* Testigos */}
          {(
            [
              ["left", -0.06, 0.078],
              ["right", 0.06, 0.078],
              ["lights", -0.016, 0.0],
              ["brake", 0.016, 0.0],
              ["4x4", -0.016, -0.026],
              ["engine", 0.016, -0.026],
            ] as const
          ).map(([icon, x, y]) => (
            <mesh key={icon} position={[x, y, 0.002]} material={mats.tell[icon]}>
              <planeGeometry args={[0.022, 0.022]} />
            </mesh>
          ))}
        </group>

        {/* Retrovisor */}
        <group position={[0, 1.29, 0.6]}>
          <mesh position={[0, 0.05, 0.02]} material={m.trim}>
            <boxGeometry args={[0.015, 0.06, 0.015]} />
          </mesh>
          <mesh material={m.trim}>
            <boxGeometry args={[0.3, 0.085, 0.025]} />
          </mesh>
          <mesh position={[0, 0, -0.014]} material={m.chrome}>
            <boxGeometry args={[0.28, 0.07, 0.004]} />
          </mesh>
          {/* Lo que se ve en el espejo (cámara hacia atrás) */}
          <mesh position={[0, 0, -0.0165]} rotation-y={Math.PI} material={mirrors.center.material}>
            <planeGeometry args={[0.28, 0.07]} />
          </mesh>
        </group>
      </group>
    </group>
  );
}
