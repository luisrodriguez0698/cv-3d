"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import { BackSide, Color, DirectionalLight, Fog, HemisphereLight, Mesh, PerspectiveCamera, ShaderMaterial, Vector3 } from "three";
import { carState } from "@/lib/carState";
import { envState, PRESETS, sampleEnv } from "@/lib/environment";
import { useGame } from "@/store/useGame";
import { tunnelState } from "@/lib/fxState";

const BLACK = new Color("#050506");

/** Dirección hacia el sol (o la luna). Vector compartido: lo anima <DayNight>. */
export const SUN_DIR = new Vector3(...PRESETS[1].sunDir).normalize();

const SHADOW_SIZE = 48;

/** Sol/luna direccional que sigue al coche: sombras nítidas con un mapa pequeño. */
function Sun({ lightRef }: { lightRef: React.RefObject<DirectionalLight | null> }) {
  const quality = useGame((s) => s.quality);
  const scene = useThree((s) => s.scene);
  const mapSize = quality === "high" ? 2048 : 1024;

  useEffect(() => {
    const l = lightRef.current;
    if (!l) return;
    scene.add(l.target);
    return () => void scene.remove(l.target);
  }, [scene, lightRef]);

  useFrame(() => {
    const l = lightRef.current;
    if (!l) return;
    // Ajuste a la rejilla de texeles para evitar parpadeo de sombras al moverse.
    const texel = (SHADOW_SIZE * 2) / mapSize;
    const x = Math.round(carState.position.x / texel) * texel;
    const z = Math.round(carState.position.z / texel) * texel;
    l.target.position.set(x, 0, z);
    l.position.set(x + SUN_DIR.x * 90, SUN_DIR.y * 90, z + SUN_DIR.z * 90);
    l.target.updateMatrixWorld();
  }, -20);

  return (
    <directionalLight
      ref={lightRef}
      color="#fff1dc"
      intensity={2.8}
      castShadow={quality !== "low"}
      shadow-mapSize={[mapSize, mapSize]}
      shadow-bias={-0.0004}
      shadow-normalBias={0.04}
      shadow-camera-left={-SHADOW_SIZE}
      shadow-camera-right={SHADOW_SIZE}
      shadow-camera-top={SHADOW_SIZE}
      shadow-camera-bottom={-SHADOW_SIZE}
      shadow-camera-near={10}
      shadow-camera-far={200}
    />
  );
}

/** Cúpula de cielo: degradado, disco de sol/luna con halo y estrellas procedurales de noche. */
function useSkyMaterial() {
  return useMemo(
    () =>
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uTop: { value: new Color() },
          uMiddle: { value: new Color() },
          uHorizon: { value: new Color() },
          uHalo: { value: new Color() },
          uDisc: { value: new Color() },
          uSun: { value: SUN_DIR },
          uStars: { value: 0 },
        },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            gl_Position = p.xyww;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uTop; uniform vec3 uMiddle; uniform vec3 uHorizon;
          uniform vec3 uHalo; uniform vec3 uDisc; uniform vec3 uSun; uniform float uStars;
          varying vec3 vDir;
          void main() {
            vec3 d = normalize(vDir);
            float h = clamp(d.y, -1.0, 1.0);
            vec3 col = mix(uHorizon, uMiddle, smoothstep(0.0, 0.18, h));
            col = mix(col, uTop, smoothstep(0.12, 0.65, h));
            col = mix(col, uHorizon * 0.95, smoothstep(0.0, -0.2, h));
            float s = max(dot(d, uSun), 0.0);
            col += uHalo * pow(s, 12.0) * 0.55;
            col += uDisc * 1.6 * smoothstep(0.9985, 0.9993, s) * 2.0;
            // Estrellas: celdas en coordenadas esféricas, solo algunas encendidas.
            if (uStars > 0.01) {
              vec2 uv = vec2(atan(d.z, d.x), asin(d.y)) * 140.0;
              vec2 id = floor(uv);
              vec2 f = fract(uv) - 0.5;
              float rnd = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
              float star = step(0.986, rnd) * smoothstep(0.12, 0.0, length(f)) * smoothstep(0.02, 0.3, d.y);
              col += vec3(0.9, 0.95, 1.0) * star * uStars * (1.2 + rnd * 2.0);
            }
            gl_FragColor = vec4(col, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
}

/** Anima la transición entre día, atardecer y noche. */
function DayNight({ sky, sun, hemi, dome }: { sky: ShaderMaterial; sun: React.RefObject<DirectionalLight | null>; hemi: React.RefObject<HemisphereLight | null>; dome: React.RefObject<Mesh | null> }) {
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const tmp = useMemo(() => new Color(), []);

  useFrame((_, dt) => {
    const target = useGame.getState().timeOfDay;
    const delta = target - envState.t;
    // Transición de ~2.5 s entre ambientes contiguos.
    envState.t += Math.sign(delta) * Math.min(Math.abs(delta), dt * 0.8);
    envState.night = Math.min(1, Math.max(0, envState.t - 1));
    const rainTarget = useGame.getState().raining ? 1 : 0;
    envState.rain += Math.sign(rainTarget - envState.rain) * Math.min(Math.abs(rainTarget - envState.rain), dt * 0.4);
    const rain = envState.rain;

    const { col, num, dir } = sampleEnv(envState.t);
    const u = sky.uniforms;
    col("skyTop", u.uTop!.value as Color);
    col("skyMiddle", u.uMiddle!.value as Color);
    col("skyHorizon", u.uHorizon!.value as Color);
    col("halo", u.uHalo!.value as Color);
    col("disc", u.uDisc!.value as Color);
    u.uStars!.value = num("stars") * (1 - rain);
    // Nubes de tormenta: el cielo se vuelve gris.
    if (rain > 0) {
      tmp.set(envState.night > 0.5 ? "#151a26" : "#7c8594");
      (u.uTop!.value as Color).lerp(tmp, rain * 0.85);
      (u.uMiddle!.value as Color).lerp(tmp, rain * 0.85);
      (u.uHorizon!.value as Color).lerp(tmp, rain * 0.75);
      (u.uHalo!.value as Color).multiplyScalar(1 - rain * 0.9);
      (u.uDisc!.value as Color).multiplyScalar(1 - rain * 0.95);
    }
    SUN_DIR.copy(dir);

    if (scene.background instanceof Color) scene.background.copy(u.uHorizon!.value as Color);
    if (scene.fog instanceof Fog) {
      col("fog", scene.fog.color);
      if (rain > 0) scene.fog.color.lerp(tmp, rain * 0.7);
      // Dentro de un túnel la niebla es negra: lo lejos se pierde en la oscuridad.
      if (tunnelState.dark > 0) scene.fog.color.lerp(BLACK, tunnelState.dark * 0.95);
      scene.fog.near = num("fogNear") * (1 - rain * 0.6);
      scene.fog.far = num("fogFar") * (1 - rain * 0.45);
      // No dibujar lo que la niebla ya tapa del todo: el plano lejano de la cámara llega justo
      // hasta donde termina la niebla (antes eran 900 m aunque más allá de ~450 m no se veía nada).
      const far = Math.round(Math.min(900, scene.fog.far + 60) / 10) * 10;
      if (camera.far !== far) {
        camera.far = far;
        camera.updateProjectionMatrix();
      }
    }
    // El cielo acompaña a la cámara y cabe dentro del plano lejano.
    const d = dome.current;
    if (d) {
      d.position.copy(camera.position);
      d.scale.setScalar((camera.far * 0.92) / 800);
    }
    // Túnel oscuro: se apaga el ambiente (solo quedan los faros).
    const lit = 1 - tunnelState.dark * 0.94;
    scene.environmentIntensity = num("envIntensity") * lit;

    const s = sun.current;
    if (s) {
      col("sunColor", s.color);
      s.intensity = num("sunIntensity") * (1 - rain * 0.65) * lit;
    }
    const h = hemi.current;
    if (h) {
      col("hemiSky", h.color);
      col("hemiGround", tmp);
      h.groundColor.copy(tmp);
      h.intensity = num("hemiIntensity") * (1 - rain * 0.3) * lit;
    }
  }, -25);

  return null;
}

export default function Lighting() {
  const sky = useSkyMaterial();
  const sun = useRef<DirectionalLight>(null);
  const hemi = useRef<HemisphereLight>(null);
  const dome = useRef<Mesh>(null);
  return (
    <>
      <color attach="background" args={[PRESETS[1].skyHorizon]} />
      <fog attach="fog" args={[PRESETS[1].fog, 110, 420]} />
      <mesh ref={dome} material={sky} renderOrder={-1} frustumCulled={false}>
        <sphereGeometry args={[800, 32, 16]} />
      </mesh>
      <hemisphereLight ref={hemi} args={["#ffe6cc", "#6a9a55", 0.9]} />
      <Sun lightRef={sun} />
      <DayNight sky={sky} sun={sun} hemi={hemi} dome={dome} />
      {/* Mapa de entorno generado localmente (sin descargar HDRIs): reflejos en la pintura y el agua. */}
      <Environment resolution={128} frames={1} environmentIntensity={0.6}>
        <Lightformer form="rect" intensity={3} color="#ffd2a6" position={[-6, 4, -8]} scale={[12, 4, 1]} />
        <Lightformer form="rect" intensity={1.5} color="#8fb6ff" position={[0, 10, 0]} rotation-x={Math.PI / 2} scale={[20, 20, 1]} />
        <Lightformer form="ring" intensity={4} color="#fff0dc" position={[-10, 6, -12]} scale={3} />
        <Lightformer form="rect" intensity={0.6} color="#d8c7ad" position={[0, -4, 0]} rotation-x={-Math.PI / 2} scale={[20, 20, 1]} />
      </Environment>
    </>
  );
}
