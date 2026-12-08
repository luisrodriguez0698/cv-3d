"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { CuboidCollider, CylinderCollider, RigidBody, type RapierRigidBody } from "@react-three/rapier";
import { Color, MeshStandardMaterial, Sprite, SpriteMaterial, Vector3 } from "three";
import { SKILLS_SIGN, SKILL_STACKS, ahead } from "@/lib/zones";
import { levelPopupTexture, skillBlockTexture } from "@/lib/canvasTexture";
import { skillCategoryLabel, type Skill, type SkillCategory } from "@/data/cv";
import { useWorld } from "@/store/useWorld";
import { useGame } from "@/store/useGame";
import { gameAudio } from "@/lib/audio";
import { carState } from "@/lib/carState";
import { FONT } from "../Props";

export const CATEGORY_COLOR: Record<SkillCategory, string> = {
  frontend: "#4f8cff",
  backend: "#ff6b5b",
  herramientas: "#22c38e",
  blandas: "#c86bff",
};

const BW = 2.4;
const BH = 1.2;
const BD = 1.2;
/** Solo cuentan los bloques que tumbas tú (cerca de tu coche), no los que empuja otro jugador. */
const MINE_RADIUS = 9;
/** Velocidad a partir de la cual el bloque "sale volando" y muestra su nivel. */
const POP_SPEED = 1.8;
const POPUP_TIME = 3.2;

/** Filas de una pirámide para n bloques: p. ej. 10 → [4,3,2,1]. */
function pyramidRows(n: number) {
  let k = 1;
  while ((k * (k + 1)) / 2 < n) k++;
  const rows: number[] = [];
  let left = n;
  for (let r = k; r >= 1 && left > 0; r--) {
    const c = Math.min(r, left);
    rows.push(c);
    left -= c;
  }
  return rows;
}

interface BlockSpec {
  skill: Skill;
  position: [number, number, number];
  yaw: number;
  color: string;
}

const BLOCKS: BlockSpec[] = SKILL_STACKS.flatMap((stack) => {
  const rows = pyramidRows(stack.skills.length);
  const c = Math.cos(stack.yaw);
  const s = Math.sin(stack.yaw);
  const out: BlockSpec[] = [];
  let idx = 0;
  rows.forEach((count, row) => {
    for (let i = 0; i < count; i++) {
      const skill = stack.skills[idx++]!;
      const lx = (i - (count - 1) / 2) * (BW + 0.05);
      const y = BH / 2 + row * BH + 0.02;
      out.push({ skill, position: [stack.position[0] + lx * c, y, stack.position[1] - lx * s], yaw: stack.yaw, color: CATEGORY_COLOR[stack.category] });
    }
  });
  return out;
});

/**
 * Bloques de skills con física (dentro de <Physics>). El texto va pintado en la textura,
 * así no hay <Text> (que suspende) dentro del árbol de física.
 */
export function SkillBlocks() {
  const bodies = useRef<(RapierRigidBody | null)[]>([]);
  const lastPop = useRef<number[]>(BLOCKS.map(() => -10));
  const discoverSkill = useWorld((s) => s.discoverSkill);

  const materials = useMemo(
    () =>
      BLOCKS.map((b) => {
        const face = new MeshStandardMaterial({ map: skillBlockTexture(b.skill.name, b.skill.level, b.color), roughness: 0.5 });
        const side = new MeshStandardMaterial({ color: new Color(b.color).multiplyScalar(0.85), roughness: 0.6 });
        return [side, side, side, side, face, face];
      }),
    [],
  );

  // Pool de burbujas de nivel.
  const popups = useMemo(
    () =>
      Array.from({ length: 6 }, () => {
        const sprite = new Sprite(new SpriteMaterial({ transparent: true, depthTest: false, toneMapped: false }));
        sprite.scale.set(4, 1.5, 1);
        sprite.visible = false;
        sprite.renderOrder = 10;
        return { sprite, block: -1, t: 0 };
      }),
    [],
  );
  const textures = useMemo(() => BLOCKS.map((b) => levelPopupTexture(b.skill.name, b.skill.level)), []);
  const tmp = useMemo(() => new Vector3(), []);

  useFrame((state, dt) => {
    const now = state.clock.elapsedTime;
    BLOCKS.forEach((b, i) => {
      const body = bodies.current[i];
      if (!body || body.isSleeping()) return;
      const v = body.linvel();
      if (Math.hypot(v.x, v.y, v.z) > POP_SPEED && now - lastPop.current[i]! > POPUP_TIME + 1) {
        lastPop.current[i] = now;
        const t = body.translation();
        const mine = Math.hypot(t.x - carState.position.x, t.z - carState.position.z) < MINE_RADIUS;
        if (mine) {
          discoverSkill(b.skill.name);
          useGame.getState().pushSkillToast({ name: b.skill.name, level: b.skill.level, category: b.skill.category });
          gameAudio.chime(b.skill.level);
        }
        const slot = popups.reduce((best, p) => (p.t < best.t ? p : best), popups[0]!);
        slot.block = i;
        slot.t = POPUP_TIME;
        slot.sprite.material.map = textures[i]!;
        slot.sprite.material.needsUpdate = true;
        slot.sprite.visible = true;
      }
    });
    for (const p of popups) {
      if (p.t <= 0) continue;
      p.t -= dt;
      const body = bodies.current[p.block];
      if (!body || p.t <= 0) {
        p.sprite.visible = false;
        p.t = 0;
        continue;
      }
      const t = body.translation();
      tmp.set(t.x, t.y + 2.2 + (POPUP_TIME - p.t) * 0.4, t.z);
      p.sprite.position.copy(tmp);
      const fade = Math.min(1, p.t / 0.5, (POPUP_TIME - p.t) / 0.2);
      p.sprite.material.opacity = fade;
    }
  });

  return (
    <>
      {BLOCKS.map((b, i) => (
        <RigidBody key={b.skill.name} ref={(el) => void (bodies.current[i] = el)} position={b.position} rotation={[0, b.yaw, 0]} colliders={false} linearDamping={0.15} angularDamping={0.25}>
          <CuboidCollider args={[BW / 2, BH / 2, BD / 2]} mass={2.5} friction={0.8} restitution={0.2} />
          <mesh material={materials[i]} castShadow receiveShadow>
            <boxGeometry args={[BW, BH, BD]} />
          </mesh>
        </RigidBody>
      ))}
      {popups.map((p, i) => (
        <primitive key={i} object={p.sprite} />
      ))}
      {/* Poste del cartel principal */}
      <RigidBody type="fixed" colliders={false} position={[SKILLS_SIGN.position[0], 0, SKILLS_SIGN.position[1]]}>
        <CylinderCollider args={[1.5, 0.25]} position={[0, 1.5, 0]} />
      </RigidBody>
    </>
  );
}

/** Carteles de categoría y cartel principal (fuera de <Physics>). */
export function SkillsSigns() {
  const total = BLOCKS.length;
  return (
    <>
      <group position={[SKILLS_SIGN.position[0], 0, SKILLS_SIGN.position[1]]} rotation-y={SKILLS_SIGN.yaw}>
        <mesh position={[0, 1.6, 0]} castShadow>
          <cylinderGeometry args={[0.15, 0.2, 3.2, 8]} />
          <meshStandardMaterial color="#2c2838" />
        </mesh>
        <mesh position={[0, 3.6, 0]} castShadow>
          <boxGeometry args={[5.4, 1.9, 0.2]} />
          <meshStandardMaterial color="#22c38e" />
        </mesh>
        <Text font={FONT} fontSize={0.62} position={[0, 3.95, 0.12]} color="#fff" anchorX="center" anchorY="middle">
          {`${total} SKILLS`}
        </Text>
        <Text font={FONT} fontSize={0.32} position={[0, 3.2, 0.12]} color="#eafff6" anchorX="center" anchorY="middle" maxWidth={5}>
          ¡Choca los bloques para ver su nivel!
        </Text>
      </group>
      {SKILL_STACKS.map((s) => {
        const p = ahead(s.position, s.yaw, 3.2);
        return (
          <Text
            key={s.category}
            font={FONT}
            fontSize={0.55}
            position={[p[0], 0.08, p[1]]}
            rotation={[-Math.PI / 2, 0, s.yaw]}
            color={CATEGORY_COLOR[s.category]}
            anchorX="center"
            anchorY="middle"
            outlineWidth={0.03}
            outlineColor="#ffffff"
          >
            {skillCategoryLabel[s.category].toUpperCase()}
          </Text>
        );
      })}
    </>
  );
}
