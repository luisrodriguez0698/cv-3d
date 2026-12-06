/**
 * Coleccionables "</>": 4 en el aire tras las rampas (hay que saltar) y 6 escondidos
 * por las colinas. Posiciones deterministas: siempre en el mismo sitio.
 */
import { RAMPS, isFreeSpot, seededRandom } from "@/lib/world";
import { heightAt } from "@/lib/terrain";

export const TOKEN_COUNT = 10;

export const TOKENS: [number, number, number][] = (() => {
  const out: [number, number, number][] = [];
  // En el aire, delante de cada rampa (en la trayectoria del salto).
  for (const r of RAMPS) {
    const d = r.size[1] / 2 + 7;
    const x = r.position[0] + Math.sin(r.yaw) * d;
    const z = r.position[1] + Math.cos(r.yaw) * d;
    out.push([x, heightAt(x, z) + 3.2, z]);
  }
  // Escondidos: preferimos colinas y lugares alejados de las carreteras.
  const rand = seededRandom(4242);
  let guard = 0;
  while (out.length < TOKEN_COUNT && guard++ < 6000) {
    const a = rand() * Math.PI * 2;
    const r = 40 + rand() * 88;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (!isFreeSpot(x, z, 2)) continue;
    const h = heightAt(x, z);
    if (guard < 4000 && h < 1.5) continue; // al principio solo colinas
    if (out.some((t) => Math.hypot(t[0] - x, t[2] - z) < 30)) continue;
    out.push([x, h + 1.6, z]);
  }
  return out;
})();
