"use client";

import { remoteMotion } from "@/lib/carHits";
import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Euler, PerspectiveCamera, Quaternion, Vector3 } from "three";
import { carState } from "@/lib/carState";
import { CAMERA_LIMITS, INTRO_DURATION, PHOTO_LIMITS, cameraControl, cockpitAnchor, photo } from "@/lib/cameraControl";
import { useGame } from "@/store/useGame";
import { heightAt } from "@/lib/terrain";

const _desired = new Vector3();
const _look = new Vector3();
const _lookCurrent = new Vector3();
const _center = new Vector3();
const _q = new Quaternion();
const _qLook = new Quaternion();
const _e = new Euler();
/** Plano cercano: muy corto dentro de la cabina (para ver el volante), normal fuera. */
const NEAR = { chase: 0.3, cockpit: 0.04 };

function setNear(camera: PerspectiveCamera, near: number) {
  if (camera.near === near) return;
  camera.near = near;
  camera.updateProjectionMatrix();
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Elevación base de la cámara de persecución (≈ altura 3.1 a 7.2 m). */
const BASE_PITCH = Math.atan2(3.5, 7.8);
const BASE_DIST = Math.hypot(3.5, 7.8);

function lerpAngle(a: number, b: number, t: number) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** Límites de la cámara: más amplios en el modo foto. */
const limits = () => (useGame.getState().photoMode ? PHOTO_LIMITS : CAMERA_LIMITS);

/** Arrastrar (ratón o dedo) para orbitar y rueda para acercar/alejar, sobre el lienzo 3D. */
function useOrbitInput() {
  const el = useThree((s) => s.gl.domElement);

  useEffect(() => {
    const pointers = new Map<number, { x: number; y: number }>();
    let pinchStart = 0;
    let zoomStart = 1;

    const blocked = () => useGame.getState().openPanel !== null || useGame.getState().phase !== "playing";

    const down = (e: PointerEvent) => {
      if (blocked()) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      el.setPointerCapture(e.pointerId);
      cameraControl.dragging = true;
      cameraControl.lastInput = performance.now();
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinchStart = Math.hypot(a!.x - b!.x, a!.y - b!.y);
        zoomStart = cameraControl.zoom;
      }
      el.style.cursor = "grabbing";
    };

    const move = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      cameraControl.lastInput = performance.now();

      if (pointers.size === 2) {
        // Pellizco en móvil: zoom.
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
        const L = limits();
        if (pinchStart > 0) cameraControl.zoom = clamp((zoomStart * pinchStart) / d, L.zoomMin, L.zoomMax);
        return;
      }
      const k = e.pointerType === "mouse" ? 0.006 : 0.009;
      cameraControl.yawOffset = wrap(cameraControl.yawOffset - dx * k);
      cameraControl.pitchOffset = clamp(cameraControl.pitchOffset + dy * k * 0.8, limits().pitchMin, limits().pitchMax);
    };

    const up = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinchStart = 0;
      if (pointers.size === 0) {
        cameraControl.dragging = false;
        cameraControl.lastInput = performance.now();
        el.style.cursor = "grab";
      }
    };

    const wheel = (e: WheelEvent) => {
      if (blocked()) return;
      e.preventDefault();
      cameraControl.zoom = clamp(cameraControl.zoom * Math.exp(e.deltaY * 0.0012), limits().zoomMin, limits().zoomMax);
    };

    el.style.cursor = "grab";
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
      cameraControl.dragging = false;
    };
  }, [el]);
}

/**
 * Cámara de persecución estilo GTA:
 * sigue el rumbo del coche, se puede orbitar libremente y, al conducir, vuelve sola detrás.
 */
export default function ChaseCamera() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const yaw = useRef<number | null>(null);
  const initialized = useRef(false);
  const droneAngle = useRef<number | null>(null);
  useOrbitInput();

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);
    const p = carState.position;
    const speed = Math.abs(carState.speed);
    const speedK = Math.min(speed / 30, 1);
    const cc = cameraControl;

    // ── Intro tipo dron: vuelo en espiral desde lo alto de la isla hasta detrás de la camioneta ──
    const game = useGame.getState();
    if (game.intro === "playing") {
      cc.introT = Math.min(1, cc.introT + Math.min(rawDelta, 1 / 20) / INTRO_DURATION);
      const t = cc.introT;
      const u = smooth(t);
      yaw.current = carState.yaw;
      const horizEnd = Math.cos(BASE_PITCH) * BASE_DIST;
      const heightEnd = Math.sin(BASE_PITCH) * BASE_DIST;
      // Ángulo final = detrás del coche; se llega girando ~140° alrededor de la isla.
      const endAngle = Math.atan2(-Math.cos(carState.yaw), -Math.sin(carState.yaw));
      const angle = endAngle - (1 - u) * 2.4;
      const radius = lerp(170, horizEnd, u);
      _center.set(0, 0, 0).lerp(p, smooth(Math.min(1, t / 0.8)));
      _desired.set(_center.x + Math.cos(angle) * radius, p.y + lerp(95, heightEnd, Math.pow(u, 0.85)), _center.z + Math.sin(angle) * radius);
      _desired.y = Math.max(_desired.y, heightAt(_desired.x, _desired.z) + 2);
      _look.set(0, 4, 0).lerp(_lookCurrent.set(p.x, p.y + 1.3, p.z), smooth(Math.min(1, Math.max(0, (t - 0.1) / 0.8))));
      camera.position.copy(_desired);
      camera.lookAt(_look);
      _lookCurrent.copy(_look);
      initialized.current = true;
      if (camera.fov !== 55) {
        camera.fov = 55;
        camera.updateProjectionMatrix();
      }
      if (t >= 1) game.setIntro("done");
      return;
    }

    // ── Dron (al terminar una carrera): vuela en círculos alrededor del coche que se está viendo ──
    if (cc.drone.active) {
      const other = cc.drone.target ? remoteMotion.get(cc.drone.target) : undefined;
      const tx = other?.x ?? p.x;
      const ty = other?.y ?? p.y;
      const tz = other?.z ?? p.z;
      if (droneAngle.current === null) droneAngle.current = Math.atan2(camera.position.z - tz, camera.position.x - tx);
      droneAngle.current += dt * 0.22;
      const a = droneAngle.current;
      const r = 20 + Math.sin(performance.now() / 4000) * 4;
      _desired.set(tx + Math.cos(a) * r, ty + 9 + Math.sin(performance.now() / 5200) * 2.5, tz + Math.sin(a) * r);
      _desired.y = Math.max(_desired.y, heightAt(_desired.x, _desired.z) + 4);
      camera.position.lerp(_desired, 1 - Math.exp(-2.2 * dt));
      _lookCurrent.lerp(_look.set(tx, ty + 1, tz), 1 - Math.exp(-5 * dt));
      camera.lookAt(_lookCurrent);
      setNear(camera, NEAR.chase);
      if (Math.abs(camera.fov - 55) > 0.05) {
        camera.fov += (55 - camera.fov) * (1 - Math.exp(-3 * dt));
        camera.updateProjectionMatrix();
      }
      initialized.current = false;
      return;
    }
    droneAngle.current = null;

    // Rumbo base: detrás del coche, con algo de retraso (más en el aire o derrapando).
    if (yaw.current === null) yaw.current = carState.yaw;
    const follow = carState.grounded ? (carState.drifting ? 2.2 : 3.5) : 1.2;
    yaw.current = lerpAngle(yaw.current, carState.yaw, 1 - Math.exp(-follow * dt));

    // Recentrado: inmediato con C; automático al conducir tras soltar la cámara.
    const idle = (performance.now() - cc.lastInput) / 1000;
    const driving = speed > 2.5;
    if (cc.recenterNow) {
      cc.yawOffset = 0;
      cc.pitchOffset = 0;
      cc.zoom = 1;
      cc.recenterNow = false;
    } else if (!cc.dragging && driving && idle > CAMERA_LIMITS.recenterDelay && !game.photoMode) {
      const k = 1 - Math.exp(-(1.2 + speedK * 2.5) * dt);
      cc.yawOffset = wrap(cc.yawOffset) * (1 - k);
      cc.pitchOffset *= 1 - k;
    }

    // ── Vista desde el asiento del conductor: la cabeza va pegada a la carrocería (se mueve con
    // la suspensión) y se puede mirar alrededor arrastrando; al conducir vuelve a mirar al frente.
    if (cc.mode === "cockpit" && !game.photoMode) {
      cockpitAnchor.updateWorldMatrix(true, false);
      cockpitAnchor.getWorldPosition(camera.position);
      cockpitAnchor.getWorldQuaternion(_q);
      const lookPitch = clamp(-cc.pitchOffset * 1.1 - 0.06, -0.95, 0.45);
      _qLook.setFromEuler(_e.set(lookPitch, Math.PI + cc.yawOffset, 0, "YXZ"));
      camera.quaternion.copy(_q).multiply(_qLook);
      if (carState.shake > 0.01) {
        const s = carState.shake * 0.05;
        camera.position.x += (Math.random() - 0.5) * s;
        camera.position.y += (Math.random() - 0.5) * s;
        carState.shake *= Math.exp(-5 * dt);
      }
      setNear(camera, NEAR.cockpit);
      const fov = 68 + speedK * 8;
      if (Math.abs(camera.fov - fov) > 0.05) {
        camera.fov += (fov - camera.fov) * (1 - Math.exp(-4 * dt));
        camera.updateProjectionMatrix();
      }
      // Al volver a la cámara de fuera, se coloca directamente detrás.
      initialized.current = false;
      return;
    }
    setNear(camera, NEAR.chase);

    // Posición orbital alrededor del coche.
    const camYaw = yaw.current + cc.yawOffset;
    const pitch = clamp(BASE_PITCH + cc.pitchOffset, game.photoMode ? -0.25 : 0.05, game.photoMode ? 1.5 : 1.25);
    const dist = (BASE_DIST + speedK * 2.9) * cc.zoom;
    const horiz = Math.cos(pitch) * dist;
    _desired.set(p.x - Math.sin(camYaw) * horiz, p.y + Math.sin(pitch) * dist, p.z - Math.cos(camYaw) * horiz);
    _desired.y = Math.max(_desired.y, heightAt(_desired.x, _desired.z) + 1.4, 1.0);

    // Mirar un poco por delante del coche solo cuando la cámara está detrás de él.
    const lead = 3 * Math.max(0, Math.cos(cc.yawOffset));
    _look.set(p.x + Math.sin(yaw.current) * lead, p.y + 1.3, p.z + Math.cos(yaw.current) * lead);

    if (!initialized.current) {
      camera.position.copy(_desired);
      _lookCurrent.copy(_look);
      initialized.current = true;
    }
    // Más reactiva mientras el jugador la mueve, más suave cuando la lleva el coche.
    const posRate = cc.dragging ? 16 : 7;
    camera.position.lerp(_desired, 1 - Math.exp(-posRate * dt));
    _lookCurrent.lerp(_look, 1 - Math.exp(-12 * dt));
    camera.lookAt(_lookCurrent);

    // Temblor de cámara en choques y explosiones.
    if (carState.shake > 0.01) {
      const s = carState.shake * 0.45;
      camera.position.x += (Math.random() - 0.5) * s;
      camera.position.y += (Math.random() - 0.5) * s;
      camera.position.z += (Math.random() - 0.5) * s;
      carState.shake *= Math.exp(-5 * dt);
    }

    const fov = game.photoMode ? photo.fov : 55 + speedK * 13;
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov += (fov - camera.fov) * (1 - Math.exp(-4 * dt));
      camera.updateProjectionMatrix();
    }
  }, -30);

  return null;
}
