import { MeshBasicMaterial, Object3D, PerspectiveCamera, WebGLRenderTarget, type Camera, type Scene, type WebGLRenderer } from "three";

/**
 * Retrovisores que reflejan de verdad (solo en la vista interior): una cámara pequeña por espejo
 * renderiza la escena hacia atrás a una textura. El retrovisor central y el lateral del conductor se
 * turnan cada fotograma para que el costo sea, como mucho, un render extra de baja resolución.
 */

interface Mirror {
  /** Punto y orientación del espejo (las cámaras miran hacia su -Z local, o sea hacia atrás del coche). */
  anchor: Object3D;
  camera: PerspectiveCamera;
  target: WebGLRenderTarget;
  material: MeshBasicMaterial;
}

function makeMirror(width: number, height: number, fov: number): Mirror {
  const target = new WebGLRenderTarget(width, height);
  const map = target.texture;
  // Un espejo invierte izquierda y derecha.
  map.repeat.x = -1;
  map.offset.x = 1;
  return {
    anchor: new Object3D(),
    // Lo lejano en un espejo pequeño ni se distingue: 160 m bastan y se dibuja mucho menos.
    camera: new PerspectiveCamera(fov, width / height, 0.1, 160),
    target,
    material: new MeshBasicMaterial({ map, visible: false }),
  };
}

export const mirrors = {
  /** Retrovisor central, ancho y bajito. */
  center: makeMirror(320, 96, 24),
  /** Espejo lateral del conductor (lado +X), alto. */
  side: makeMirror(128, 176, 36),
};

let turn = 0;

/** Prepara los materiales de los espejos (se llama al cargar para que no haya tirón al entrar a la vista interior). */
export function setMirrorsVisible(v: boolean) {
  mirrors.center.material.visible = v;
  mirrors.side.material.visible = v;
}

/** Dibuja una vez cada espejo (al cargar): compila las variantes de los materiales que usan los espejos. */
export function warmMirrors(gl: WebGLRenderer, scene: Scene) {
  const prevTarget = gl.getRenderTarget();
  const autoShadow = gl.shadowMap.autoUpdate;
  gl.shadowMap.autoUpdate = false;
  for (const m of [mirrors.center, mirrors.side]) {
    m.anchor.updateWorldMatrix(true, false);
    m.anchor.matrixWorld.decompose(m.camera.position, m.camera.quaternion, m.camera.scale);
    m.camera.updateMatrixWorld();
    gl.setRenderTarget(m.target);
    gl.render(scene, m.camera as Camera);
  }
  gl.setRenderTarget(prevTarget);
  gl.shadowMap.autoUpdate = autoShadow;
}

/** Actualiza los espejos (uno por fotograma) o los apaga si no se está en la vista interior. */
export function renderMirrors(gl: WebGLRenderer, scene: Scene, active: boolean, lowQuality: boolean) {
  const list = [mirrors.center, mirrors.side];
  for (const m of list) m.material.visible = active;
  if (!active) return;
  turn++;
  // Un espejo cada 2 fotogramas (cada uno se refresca cada 4); en calidad baja, cada 4 (cada 8).
  const every = lowQuality ? 4 : 2;
  if (turn % every !== 0) return;
  const m = list[(turn / every) % 2]!;
  // Espejo arrancado en un choque: nada que reflejar.
  if (m.anchor.parent && !m.anchor.parent.visible) return;
  m.anchor.updateWorldMatrix(true, false);
  m.anchor.matrixWorld.decompose(m.camera.position, m.camera.quaternion, m.camera.scale);
  m.camera.updateMatrixWorld();
  // Sin el propio espejo en la escena (no se puede leer y escribir la misma textura) ni sombras nuevas.
  for (const x of list) x.material.visible = false;
  const prevTarget = gl.getRenderTarget();
  const autoShadow = gl.shadowMap.autoUpdate;
  gl.shadowMap.autoUpdate = false;
  gl.setRenderTarget(m.target);
  gl.render(scene, m.camera as Camera);
  gl.setRenderTarget(prevTarget);
  gl.shadowMap.autoUpdate = autoShadow;
  for (const x of list) x.material.visible = true;
}
