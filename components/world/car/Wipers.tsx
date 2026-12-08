"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CanvasTexture, DoubleSide, Group, MeshStandardMaterial, SRGBColorSpace } from "three";
import { carState } from "@/lib/carState";
import { envState } from "@/lib/environment";
import { gameAudio } from "@/lib/audio";
import { input } from "@/lib/input";
import { useGame } from "@/store/useGame";
import type { GlassRefs } from "./CarModel";

/**
 * Limpiaparabrisas y suciedad del parabrisas. El cristal se llena de gotas con la lluvia, de agua
 * al cruzar el río y de lodo en los lodazales; las plumas (tecla O: lento / rápido) barren lo que
 * tocan. La suciedad se pinta en una textura de canvas sobre el cristal: se ve desde dentro y fuera.
 */

/** Parabrisas (debe coincidir con CarModel): centro, inclinación y área útil. */
const GLASS_POS: [number, number, number] = [0, 1.07, 0.71];
const GLASS_TILT = -0.08;
const W = 1.52;
const H = 0.44;
/** Lienzo de suciedad (píxeles cuadrados: misma escala en x e y). */
const CW = 512;
const CH = Math.round((CW * H) / W);
const PX = CW / W;
/** Plumas en tándem: pivotes abajo, reposo casi horizontal y barrido de ~100°. */
const PIVOTS = [-0.44, 0.3];
const PIVOT_Y = -H / 2 - 0.01;
const BLADE = 0.44;
const REST = 0.05;
const SWEEP = 1.75;
/** Duración de un ciclo (ida y vuelta) por velocidad. */
const PERIOD = [0, 1.8, 1.0];

const toCanvas = (x: number, y: number): [number, number] => [(x / W + 0.5) * CW, (0.5 - y / H) * CH];

const armMat = new MeshStandardMaterial({ color: "#1a1a1e", roughness: 0.5, metalness: 0.4 });
const rubberMat = new MeshStandardMaterial({ color: "#0c0c0e", roughness: 0.9 });

function canvas() {
  const c = document.createElement("canvas");
  c.width = CW;
  c.height = CH;
  return [c, c.getContext("2d")!] as const;
}

export default function Wipers({ glass }: { glass: GlassRefs }) {
  const arms = useRef<(Group | null)[]>([]);
  const dirt = useMemo(() => {
    const [out, o] = canvas();
    const [, rain] = canvas();
    const [, mud] = canvas();
    const tex = new CanvasTexture(out);
    tex.colorSpace = SRGBColorSpace;
    const material = new MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, side: DoubleSide, roughness: 0.55, metalness: 0 });
    return { out, o, rain, mud, tex, material, changed: false };
  }, []);
  const st = useRef({ phase: 0, running: false, angle: REST, rainAcc: 0, mudAcc: 0, waterAcc: 0, mudScore: 0, hinted: false, rainHinted: false, swept: false, broken: false });

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const s = st.current;
    const game = useGame.getState();
    const d = dirt;
    const front = glass.front[0];
    const broken = !front || (front.userData.state ?? 0) >= 2;

    // Sin parabrisas (reventado) no hay nada que ensuciar.
    if (broken !== s.broken) {
      s.broken = broken;
      d.rain.clearRect(0, 0, CW, CH);
      d.mud.clearRect(0, 0, CW, CH);
      d.changed = true;
    }

    // ── Ensuciar ──
    const speed = Math.abs(carState.speed);
    if (!broken) {
      // Lluvia: gotas que se acumulan (más deprisa cuanto más rápido se va).
      if (envState.rain > 0.05) {
        s.rainAcc += envState.rain * (28 + speed * 2) * dt;
        const stretch = Math.min(3, 1 + speed / 10);
        while (s.rainAcc >= 1) {
          s.rainAcc -= 1;
          const x = Math.random() * CW;
          const y = Math.random() * CH;
          const r = 0.8 + Math.random() * 1.8;
          d.rain.fillStyle = `rgba(200,215,230,${0.14 + Math.random() * 0.16})`;
          d.rain.beginPath();
          d.rain.ellipse(x, y, r, r * stretch, 0, 0, Math.PI * 2);
          d.rain.fill();
          d.rain.fillStyle = "rgba(255,255,255,0.35)";
          d.rain.fillRect(x - r * 0.35, y - r * 0.5, 1, 1);
        }
        d.changed = true;
      }
      // Agua al cruzar el río o un charco hondo.
      if (carState.water > 0.15 && speed > 3) {
        s.waterAcc += carState.water * speed * 6 * dt;
        while (s.waterAcc >= 1) {
          s.waterAcc -= 1;
          const x = Math.random() * CW;
          const y = CH * (0.4 + Math.random() * 0.6);
          d.rain.fillStyle = `rgba(200,215,225,${0.3 + Math.random() * 0.3})`;
          d.rain.beginPath();
          d.rain.arc(x, y, 1.5 + Math.random() * 4, 0, Math.PI * 2);
          d.rain.fill();
        }
        d.changed = true;
      }
      // Lodo: salpica más con velocidad o con las llantas patinando; sobre todo la parte baja.
      const spinning = Math.abs(input.throttle) > 0.3 && speed < 2.5;
      if (carState.mud > 0.15 && (speed > 2.5 || spinning)) {
        s.mudAcc += carState.mud * (spinning ? 28 : Math.min(60, speed * 4.5)) * dt;
        while (s.mudAcc >= 1) {
          s.mudAcc -= 1;
          s.mudScore += 1;
          const x = Math.random() * CW;
          const y = CH * (1 - Math.pow(Math.random(), 0.55));
          const big = 6 + Math.random() * 16;
          const shade = 40 + Math.random() * 30;
          d.mud.fillStyle = `rgba(${shade + 30},${shade + 8},${shade - 12},${0.7 + Math.random() * 0.25})`;
          for (let k = 0; k < 5; k++) {
            d.mud.beginPath();
            d.mud.arc(x + (Math.random() - 0.5) * big * 1.6, y + (Math.random() - 0.5) * big, big * (0.3 + Math.random() * 0.5), 0, Math.PI * 2);
            d.mud.fill();
          }
          // Gotitas alrededor.
          for (let k = 0; k < 6; k++) {
            d.mud.beginPath();
            d.mud.arc(x + (Math.random() - 0.5) * big * 5, y + (Math.random() - 0.5) * big * 3, 0.8 + Math.random() * 1.8, 0, Math.PI * 2);
            d.mud.fill();
          }
        }
        d.changed = true;
      }
      // Las gotas escurren / se secan poco a poco; la lluvia también lava el lodo, muy despacio.
      d.rain.globalCompositeOperation = "destination-out";
      d.rain.fillStyle = `rgba(0,0,0,${Math.min(1, dt * (envState.rain > 0.05 ? 0.18 : 0.3))})`;
      d.rain.fillRect(0, 0, CW, CH);
      d.rain.globalCompositeOperation = "source-over";
      if (envState.rain > 0.3) {
        d.mud.globalCompositeOperation = "destination-out";
        d.mud.fillStyle = `rgba(0,0,0,${dt * 0.01 * envState.rain})`;
        d.mud.fillRect(0, 0, CW, CH);
        d.mud.globalCompositeOperation = "source-over";
      }
    }

    // ── Plumas ──
    const want = game.wipers;
    if (want > 0) s.running = true;
    const prev = s.angle;
    if (s.running) {
      const period = PERIOD[want] || PERIOD[1]!;
      const before = s.phase;
      s.phase += dt / period;
      // Sonido al iniciar la subida y la bajada.
      if (Math.floor(before * 2) !== Math.floor(s.phase * 2)) gameAudio.wiper(envState.rain < 0.05);
      if (s.phase >= 1) {
        s.phase %= 1;
        s.mudScore *= 0.45;
        // Al apagarlas terminan el ciclo y se quedan en reposo.
        if (want === 0) {
          s.running = false;
          s.phase = 0;
        }
      }
      s.angle = REST + (SWEEP * (1 - Math.cos(s.phase * Math.PI * 2))) / 2;
    }
    PIVOTS.forEach((_, i) => {
      const a = arms.current[i];
      if (a) a.rotation.z = s.angle;
    });

    // Borrar lo que barre la pluma (de la posición anterior a la actual, sin huecos).
    if (s.running && !broken && Math.abs(s.angle - prev) > 1e-4) {
      const steps = Math.max(1, Math.ceil(Math.abs(s.angle - prev) / 0.03));
      for (const ctx of [d.rain, d.mud]) {
        ctx.globalCompositeOperation = "destination-out";
        ctx.strokeStyle = "#000";
        ctx.lineCap = "round";
        ctx.lineWidth = 0.035 * PX;
        // El lodo se va casi todo en una pasada (deja un poco de embarrado que se quita en la siguiente).
        ctx.globalAlpha = ctx === d.mud ? 0.8 : 1;
        for (const px of PIVOTS) {
          ctx.beginPath();
          for (let k = 0; k <= steps; k++) {
            const a = prev + ((s.angle - prev) * k) / steps;
            const [x0, y0] = toCanvas(px + Math.cos(a) * 0.08, PIVOT_Y + Math.sin(a) * 0.08);
            const [x1, y1] = toCanvas(px + Math.cos(a) * BLADE, PIVOT_Y + Math.sin(a) * BLADE);
            ctx.moveTo(x0, y0);
            ctx.lineTo(x1, y1);
          }
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
      }
      d.changed = true;
    }

    // Componer la textura solo si algo cambió.
    if (d.changed) {
      d.changed = false;
      d.o.clearRect(0, 0, CW, CH);
      d.o.drawImage(d.mud.canvas, 0, 0);
      d.o.drawImage(d.rain.canvas, 0, 0);
      d.tex.needsUpdate = true;
    }

    // Avisos: parabrisas enlodado o lloviendo sin limpiaparabrisas.
    const key = game.gamepad ? "el botón ☰ del control" : window.matchMedia("(pointer: coarse)").matches ? "el botón del limpiaparabrisas" : "la tecla O";
    if (want === 0 && !s.hinted && s.mudScore > 30) {
      s.hinted = true;
      game.showNotice(`🧽 Parabrisas enlodado: limpia con ${key}`, 3200);
    }
    if (s.mudScore < 5) s.hinted = false;
    if (want === 0 && envState.rain > 0.5 && !s.rainHinted && !broken) {
      s.rainHinted = true;
      game.showNotice(`🌧️ Está lloviendo: enciende el limpiaparabrisas con ${key}`, 3200);
    }
    if (envState.rain < 0.05) s.rainHinted = false;
  });

  return (
    <>
      <SideMud glass={glass} />
      <group position={GLASS_POS} rotation-x={GLASS_TILT}>
        {/* Suciedad sobre la cara exterior del cristal */}
        <mesh position={[0, 0, 0.013]} material={dirt.material} renderOrder={4}>
          <planeGeometry args={[W, H]} />
        </mesh>
        {PIVOTS.map((x, i) => (
          <group key={x} ref={(el) => void (arms.current[i] = el)} position={[x, PIVOT_Y, 0.03]} rotation-z={REST}>
            <mesh rotation-x={Math.PI / 2} material={armMat}>
              <cylinderGeometry args={[0.018, 0.018, 0.03, 10]} />
            </mesh>
            <mesh position={[BLADE * 0.48, 0, 0]} material={armMat}>
              <boxGeometry args={[BLADE * 0.96, 0.012, 0.012]} />
            </mesh>
            <mesh position={[BLADE * 0.55, 0, -0.012]} material={rubberMat}>
              <boxGeometry args={[BLADE * 0.82, 0.016, 0.014]} />
            </mesh>
          </group>
        ))}
      </group>
    </>
  );
}

/** Ventanas laterales (deben coincidir con CarModel): centro z y largo; x = ±SIDE_X; alto SIDE_H. */
const SIDE_PANES: { s: 1 | -1; z: number; len: number }[] = [
  { s: 1, z: 0.33, len: 0.6 },
  { s: 1, z: -1.0, len: 1.6 },
  { s: -1, z: 0.33, len: 0.6 },
  { s: -1, z: -1.0, len: 1.6 },
];
const SIDE_X = 0.875;
const SIDE_Y = 1.1;
const SIDE_H = 0.42;
const SIDE_PX = 200;

/**
 * Lodo en las ventanas laterales: lo levantan las llantas, así que se acumula sobre todo abajo.
 * No tienen limpiaparabrisas: se seca y se cae solo en cerca de un minuto (la lluvia lo lava antes).
 */
function SideMud({ glass }: { glass: GlassRefs }) {
  const panes = useMemo(
    () =>
      SIDE_PANES.map((p) => {
        const c = document.createElement("canvas");
        c.width = Math.round(p.len * SIDE_PX);
        c.height = Math.round(SIDE_H * SIDE_PX);
        const g = c.getContext("2d")!;
        const tex = new CanvasTexture(c);
        tex.colorSpace = SRGBColorSpace;
        const material = new MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, side: DoubleSide, roughness: 0.6 });
        return { ...p, c, g, tex, material, acc: 0, fadeAcc: 0, dirty: false, broken: false };
      }),
    [],
  );

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const speed = Math.abs(carState.speed);
    const spinning = Math.abs(input.throttle) > 0.3 && speed < 2.5;
    const splashing = carState.mud > 0.15 && (speed > 2.5 || spinning);
    for (const p of panes) {
      // ¿Reventó esta ventana? Sin cristal, sin lodo.
      const pane = glass[p.s < 0 ? "left" : "right"].find((m) => Math.abs(m.position.z - p.z) < 0.01);
      // Sin ese cristal (rompió o el vehículo no lo tiene) no hay lodo.
      const broken = !pane || (pane.userData.state ?? 0) >= 2;
      if (broken !== p.broken) {
        p.broken = broken;
        p.g.clearRect(0, 0, p.c.width, p.c.height);
        p.dirty = false;
        p.tex.needsUpdate = true;
      }
      if (broken) continue;
      if (splashing) {
        p.acc += carState.mud * (spinning ? 26 : Math.min(45, speed * 3.5)) * dt * (p.len / 1.2);
        while (p.acc >= 1) {
          p.acc -= 1;
          const x = Math.random() * p.c.width;
          const y = p.c.height * (1 - Math.pow(Math.random(), 0.4) * 0.9);
          const big = 5 + Math.random() * 13;
          const shade = 40 + Math.random() * 30;
          p.g.fillStyle = `rgba(${shade + 30},${shade + 8},${shade - 12},${0.65 + Math.random() * 0.25})`;
          for (let k = 0; k < 4; k++) {
            p.g.beginPath();
            // Salpicaduras alargadas hacia atrás (el coche avanza).
            p.g.ellipse(x + (Math.random() - 0.5) * big * 2, y + (Math.random() - 0.5) * big, big * (0.5 + Math.random() * 0.6), big * (0.3 + Math.random() * 0.3), 0, 0, Math.PI * 2);
            p.g.fill();
          }
        }
        p.dirty = true;
        p.tex.needsUpdate = true;
      }
      // Se seca y se cae poco a poco (cada medio segundo, para no subir la textura en cada fotograma).
      if (p.dirty) {
        p.fadeAcc += dt;
        if (p.fadeAcc > 0.5) {
          const rate = envState.rain > 0.3 ? 0.12 : 0.035;
          p.g.globalCompositeOperation = "destination-out";
          p.g.fillStyle = `rgba(0,0,0,${Math.min(1, p.fadeAcc * rate)})`;
          p.g.fillRect(0, 0, p.c.width, p.c.height);
          p.g.globalCompositeOperation = "source-over";
          p.fadeAcc = 0;
          p.tex.needsUpdate = true;
        }
      }
    }
  });

  return (
    <>
      {panes.map((p) => (
        <mesh key={`${p.s}${p.z}`} position={[p.s * (SIDE_X + 0.009), SIDE_Y, p.z]} rotation-y={(p.s * Math.PI) / 2} material={p.material} renderOrder={4}>
          <planeGeometry args={[p.len, SIDE_H]} />
        </mesh>
      ))}
    </>
  );
}
