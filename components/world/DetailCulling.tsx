"use client";

import { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Mesh, Sphere, Vector3 } from "three";
import { useGame, type Quality } from "@/store/useGame";

/**
 * Recorte por tamaño y distancia: los objetos pequeños dejan de dibujarse cuando están lejos
 * (a 100 m un tornillo o una caja ocupan un par de píxeles, pero cada uno cuesta una llamada de
 * dibujo). Lo grande se sigue viendo hasta la niebla. Se revisa unas pocas veces por segundo.
 *
 * Se usa la capa 0 de la cámara (no `visible`) para no pisar a los componentes que ya muestran u
 * ocultan sus piezas; la capa también saca al objeto del mapa de sombras.
 */

/** Distancia de corte = radio del objeto × factor (mínimo MIN m). */
const FACTOR: Record<Quality, number> = { low: 38, medium: 60, high: 95 };
const MIN = 35;
const HIDDEN_LAYER = 31;

const _p = new Vector3();
const _s = new Vector3();
const _sphere = new Sphere();

interface CullData {
  r: number;
  culled: boolean;
}

export default function DetailCulling() {
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const t = useRef(0);

  useFrame((_, dt) => {
    t.current += dt;
    if (t.current < 0.25) return;
    t.current = 0;
    const factor = FACTOR[useGame.getState().quality];
    const cam = camera.position;
    scene.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh || !m.frustumCulled || (m as unknown as { isInstancedMesh?: boolean }).isInstancedMesh) return;
      let c = m.userData.__cull as CullData | undefined;
      if (!c) {
        const g = m.geometry;
        if (!g) return;
        if (!g.boundingSphere) g.computeBoundingSphere();
        if (!g.boundingSphere) return;
        m.getWorldScale(_s);
        _sphere.copy(g.boundingSphere);
        c = { r: _sphere.radius * Math.max(_s.x, _s.y, _s.z), culled: false };
        m.userData.__cull = c;
      }
      // Lo grande (terreno, edificios, carreteras) nunca se recorta.
      if (c.r > 12) return;
      m.getWorldPosition(_p);
      const far = _p.distanceToSquared(cam) > Math.max(MIN, c.r * factor) ** 2;
      if (far === c.culled) return;
      c.culled = far;
      if (far) {
        m.layers.disable(0);
        m.layers.enable(HIDDEN_LAYER);
      } else {
        m.layers.enable(0);
        m.layers.disable(HIDDEN_LAYER);
      }
    });
  });
  return null;
}
