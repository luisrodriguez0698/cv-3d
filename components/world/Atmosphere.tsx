"use client";

import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { AdditiveBlending, CanvasTexture, Color, Fog, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Quaternion, Sprite, SpriteMaterial, Vector3 } from "three";
import { cameraControl } from "@/lib/cameraControl";
import { carState } from "@/lib/carState";
import { envState } from "@/lib/environment";
import { heightAt } from "@/lib/terrain";
import { seededRandom } from "@/lib/world";
import { useGame } from "@/store/useGame";
import { SUN_DIR } from "./Lighting";

/** Textura radial suave (centro opaco → borde transparente), generada en un canvas. */
function radialTexture(stops: [number, string][], size = 128) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) grad.addColorStop(o, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return new CanvasTexture(c);
}

// ── Destello de lente ───────────────────────────────────────────

/** Elementos del destello: posición en la línea sol→centro (0 = sol, 1 = centro, 2 = opuesto), tamaño y color. */
const FLARE = [
  { k: 0, size: 0.55, color: "#fff2d6", kind: "glow" },
  { k: 0, size: 0.9, color: "#ffb36b", kind: "halo" },
  { k: 0.45, size: 0.07, color: "#ffd38a", kind: "ghost" },
  { k: 0.8, size: 0.16, color: "#9fe0ff", kind: "ghost" },
  { k: 1.15, size: 0.05, color: "#ffffff", kind: "ghost" },
  { k: 1.35, size: 0.22, color: "#ff9d7a", kind: "ring" },
  { k: 1.7, size: 0.11, color: "#b8ffcf", kind: "ghost" },
  { k: 2.05, size: 0.3, color: "#ffc48a", kind: "ring" },
] as const;

const _sun = new Vector3();
const _p = new Vector3();
const _local = new Vector3();
const _qInv = new Quaternion();
/** Desde la cabina, el sol solo se ve por los cristales: por encima de esta pendiente (en ejes del coche) lo tapa el techo. */
const ROOF_TAN = 0.32;

/**
 * Destello de lente cuando el sol está en pantalla (más fuerte al atardecer). Se tapa si una
 * montaña queda entre la cámara y el sol (se comprueba con el relieve, sin raycast a la escena).
 */
function LensFlare() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const group = useRef<Group>(null);
  const vis = useRef(0);
  const { geo, mats } = useMemo(() => {
    const glow = radialTexture([
      [0, "rgba(255,255,255,1)"],
      [0.2, "rgba(255,255,255,0.55)"],
      [1, "rgba(255,255,255,0)"],
    ]);
    const ghost = radialTexture([
      [0, "rgba(255,255,255,0.5)"],
      [0.7, "rgba(255,255,255,0.3)"],
      [1, "rgba(255,255,255,0)"],
    ]);
    const ring = radialTexture([
      [0, "rgba(255,255,255,0)"],
      [0.72, "rgba(255,255,255,0.05)"],
      [0.86, "rgba(255,255,255,0.45)"],
      [1, "rgba(255,255,255,0)"],
    ]);
    const tex = { glow, halo: glow, ghost, ring };
    return {
      geo: new PlaneGeometry(1, 1),
      mats: FLARE.map((f) => new MeshBasicMaterial({ map: tex[f.kind], color: new Color(f.color), transparent: true, blending: AdditiveBlending, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 })),
    };
  }, []);

  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    // El grupo vive pegado a la cámara (a 1 m delante).
    g.position.copy(camera.position);
    g.quaternion.copy(camera.quaternion);

    // Sol en coordenadas de pantalla.
    _sun.copy(camera.position).addScaledVector(SUN_DIR, 500);
    _p.copy(_sun).project(camera);
    const onScreen = _p.z < 1 && Math.abs(_p.x) < 1.25 && Math.abs(_p.y) < 1.25;
    // ¿Lo tapa el relieve? Muestreo a lo largo del rayo hacia el sol.
    let occluded = false;
    if (onScreen && SUN_DIR.y > -0.02) {
      for (let d = 4; d < 260 && !occluded; d += 6) {
        const x = camera.position.x + SUN_DIR.x * d;
        const z = camera.position.z + SUN_DIR.z * d;
        if (camera.position.y + SUN_DIR.y * d < heightAt(x, z)) occluded = true;
      }
    }
    // Desde la cabina: el techo y los postes tapan el sol (el destello no se dibuja con profundidad).
    if (!occluded && cameraControl.mode === "cockpit") {
      _local.copy(SUN_DIR).applyQuaternion(_qInv.copy(carState.quaternion).invert());
      if (_local.y > ROOF_TAN * Math.hypot(_local.x, _local.z)) occluded = true;
    }
    // Fuerza según la hora: máxima al atardecer, suave de día, nada de noche ni con lluvia.
    const t = envState.t;
    const strength = (t <= 1 ? 0.45 + 0.55 * t : Math.max(0, 1 - (t - 1) * 2.2)) * (1 - envState.rain);
    const target = onScreen && !occluded && SUN_DIR.y > -0.02 ? strength : 0;
    vis.current += (target - vis.current) * Math.min(1, dt * 6);
    g.visible = vis.current > 0.01 && useGame.getState().phase === "playing";
    if (!g.visible) return;

    // Más brillante cuanto más cerca del centro de la pantalla.
    const center = 1 - Math.min(1, Math.hypot(_p.x, _p.y) / 1.3);
    const tanY = Math.tan(((camera.fov * Math.PI) / 180) / 2);
    const tanX = tanY * camera.aspect;
    g.children.forEach((child, i) => {
      const f = FLARE[i]!;
      const nx = _p.x * (1 - f.k);
      const ny = _p.y * (1 - f.k);
      child.position.set(nx * tanX, ny * tanY, -1);
      const s = f.size * tanY * (f.kind === "halo" ? 1 : 1 + center * 0.4);
      child.scale.set(s, s, 1);
      (mats[i] as MeshBasicMaterial).opacity = vis.current * (f.kind === "ghost" || f.kind === "ring" ? 0.12 + center * 0.25 : f.kind === "halo" ? 0.12 : 0.55);
    });
  });

  return (
    <group ref={group} renderOrder={20}>
      {FLARE.map((_, i) => (
        <mesh key={i} geometry={geo} material={mats[i]} renderOrder={20} frustumCulled={false} />
      ))}
    </group>
  );
}

// ── Niebla en las montañas ──────────────────────────────────────

const MIST = 22;

/** Bancos de niebla suaves al pie de la cordillera; derivan despacio y toman el color de la niebla. */
function MountainMist() {
  const scene = useThree((s) => s.scene);
  const sprites = useRef<(Sprite | null)[]>([]);
  const { mat, items } = useMemo(() => {
    const tex = radialTexture(
      [
        [0, "rgba(255,255,255,0.75)"],
        [0.45, "rgba(255,255,255,0.35)"],
        [1, "rgba(255,255,255,0)"],
      ],
      64,
    );
    const m = new SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.5, fog: false });
    const rand = seededRandom(31);
    const items = Array.from({ length: MIST }, (_, i) => {
      const a = (i / MIST) * Math.PI * 2 + rand() * 0.25;
      const r = 120 + rand() * 18;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      return { a, r, y: Math.max(4, heightAt(x, z) * 0.55) + 2 + rand() * 4, w: 42 + rand() * 30, h: 9 + rand() * 6, ph: rand() * 10 };
    });
    return { mat: m, items };
  }, []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (scene.fog instanceof Fog) mat.color.copy(scene.fog.color).lerp(new Color("#ffffff"), 0.25 * (1 - envState.night));
    // Más densa de noche, al amanecer/atardecer y con lluvia.
    mat.opacity = 0.32 + 0.18 * envState.night + 0.12 * Math.max(0, 1 - Math.abs(envState.t - 1)) + 0.2 * envState.rain;
    items.forEach((it, i) => {
      const s = sprites.current[i];
      if (!s) return;
      const a = it.a + Math.sin(t * 0.02 + it.ph) * 0.05;
      s.position.set(Math.cos(a) * it.r, it.y + Math.sin(t * 0.15 + it.ph) * 0.8, Math.sin(a) * it.r);
    });
  });

  return (
    <>
      {items.map((it, i) => (
        <sprite key={i} ref={(s) => void (sprites.current[i] = s)} material={mat} scale={[it.w, it.h, 1]} renderOrder={1} />
      ))}
    </>
  );
}

/** Sol para los rayos (GodRays): disco brillante lejos, en la dirección del sol, siguiendo a la cámara. */
export function SunDisc({ onReady }: { onReady: (m: Mesh | null) => void }) {
  const camera = useThree((s) => s.camera);
  const mesh = useRef<Mesh | null>(null);
  const mat = useMemo(() => new MeshBasicMaterial({ color: "#fff1d0", fog: false, toneMapped: false, transparent: true }), []);
  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    m.position.copy(camera.position).addScaledVector(SUN_DIR, 600);
    // De noche (luna) y con lluvia, los rayos casi desaparecen.
    const k = (1 - envState.night * 0.85) * (1 - envState.rain * 0.9);
    mat.color.setRGB(1 * k, 0.93 * k, 0.78 * k);
    mat.opacity = SUN_DIR.y > -0.05 ? 1 : 0;
  });
  return (
    <mesh
      ref={(m) => {
        mesh.current = m;
        onReady(m);
      }}
      material={mat}
      frustumCulled={false}
    >
      <sphereGeometry args={[16, 20, 12]} />
    </mesh>
  );
}

/** Ambiente extra: destello de lente y niebla en las montañas. */
export default function Atmosphere() {
  const quality = useGame((s) => s.quality);
  return (
    <>
      {quality !== "low" && <LensFlare />}
      <MountainMist />
    </>
  );
}
