import { CanvasTexture, SRGBColorSpace } from "three";

/**
 * Texturas dibujadas en <canvas>: carteles y bloques con texto sin usar <Text> (que suspende)
 * y sin descargar imágenes. Solo se ejecuta en el navegador.
 */

const FONT = "'Fredoka', 'Outfit', system-ui, sans-serif";

function make(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  draw(ctx);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Ajusta el tamaño de fuente para que el texto quepa en `maxWidth`. */
function fit(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, maxWidth: number) {
  let s = size;
  ctx.font = `${weight} ${s}px ${FONT}`;
  while (ctx.measureText(text).width > maxWidth && s > 10) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${FONT}`;
  }
  return s;
}

/** Parte un texto en líneas de un ancho máximo. */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number) {
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
      if (lines.length === maxLines) break;
    } else line = test;
  }
  if (lines.length < maxLines && line) lines.push(line);
  if (lines.length === maxLines && words.join(" ") !== lines.join(" ")) {
    lines[maxLines - 1] = `${lines[maxLines - 1]!.replace(/\s+\S*$/, "")}…`;
  }
  return lines;
}

/** Valla publicitaria de un proyecto. */
export function billboardTexture(opts: { title: string; description: string; tech: string[]; color: string; featured: boolean }) {
  return make(1024, 576, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 1024, 576);
    g.addColorStop(0, opts.color);
    g.addColorStop(1, "#1d1830");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 576);
    // Círculos decorativos
    ctx.globalAlpha = 0.15;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(900, 80, 220, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    if (opts.featured) {
      ctx.fillStyle = "#ffb020";
      roundRect(ctx, 56, 44, 210, 52, 26);
      ctx.fill();
      ctx.fillStyle = "#1d1830";
      ctx.font = `700 30px ${FONT}`;
      ctx.fillText("★ Destacado", 76, 81);
    }

    ctx.fillStyle = "#fff";
    const title = opts.title.replace(/^TODO\s*·\s*/, "");
    fit(ctx, title, 700, 72, 912);
    ctx.fillText(title, 56, 180);

    ctx.font = `400 34px ${FONT}`;
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    wrap(ctx, opts.description, 900, 3).forEach((l, i) => ctx.fillText(l, 56, 250 + i * 46));

    // Chips de tecnologías
    let x = 56;
    let y = 430;
    ctx.font = `600 28px ${FONT}`;
    for (const t of opts.tech) {
      const w = ctx.measureText(t).width + 36;
      if (x + w > 980) {
        x = 56;
        y += 56;
        if (y > 500) break;
      }
      ctx.fillStyle = "rgba(255,255,255,0.18)";
      roundRect(ctx, x, y, w, 44, 22);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.fillText(t, x + 18, y + 31);
      x += w + 12;
    }
  });
}

/** Cara de un bloque de skill: nombre + puntos de nivel. */
export function skillBlockTexture(name: string, level: number, color: string) {
  return make(512, 256, (ctx) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = "rgba(0,0,0,0.12)";
    ctx.fillRect(0, 200, 512, 56);
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 502, 246);
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    fit(ctx, name, 700, 70, 450);
    ctx.fillText(name, 256, 128);
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(256 + (i - 2) * 40, 228, 12, 0, Math.PI * 2);
      ctx.fillStyle = i < level ? "#fff" : "rgba(255,255,255,0.3)";
      ctx.fill();
    }
  });
}

/** Burbuja flotante "Skill ★★★★☆". */
export function levelPopupTexture(name: string, level: number) {
  return make(512, 192, (ctx) => {
    ctx.fillStyle = "rgba(18,15,29,0.92)";
    roundRect(ctx, 8, 8, 496, 176, 40);
    ctx.fill();
    ctx.textAlign = "center";
    ctx.fillStyle = "#fff";
    fit(ctx, name, 700, 54, 440);
    ctx.fillText(name, 256, 80);
    ctx.font = `700 56px ${FONT}`;
    ctx.fillStyle = "#ffb020";
    ctx.fillText("★".repeat(level) + "☆".repeat(5 - level), 256, 150);
  });
}

/** Ventanas iluminadas para fachadas. */
export function windowsTexture(cols: number, rows: number, lit: string) {
  return make(256, 512, (ctx) => {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, 256, 512);
    const cw = 256 / cols;
    const rh = 512 / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const on = (r * 7 + c * 3) % 5 !== 0;
        ctx.fillStyle = on ? lit : "#1a1a22";
        ctx.fillRect(c * cw + cw * 0.18, r * rh + rh * 0.2, cw * 0.64, rh * 0.6);
      }
    }
  });
}

/**
 * Resplandor radial blanco con caída suave (tipo inverso del cuadrado): para reflejos de luz
 * en el suelo sin el borde duro de un círculo plano. Se tiñe con el color del material.
 */
let glowCache: CanvasTexture | null = null;
export function glowTexture() {
  if (glowCache) return glowCache;
  glowCache = make(256, 256, (ctx) => {
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      // Caída física aproximada: intensa en el centro, larga cola suave.
      const a = Math.pow(1 - t, 2.4) * (1 / (1 + t * t * 6));
      g.addColorStop(t, `rgba(255,255,255,${a.toFixed(3)})`);
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  });
  return glowCache;
}

/** Línea de meta a cuadros. */
export function checkerTexture() {
  const t = make(256, 64, (ctx) => {
    for (let x = 0; x < 16; x++)
      for (let y = 0; y < 4; y++) {
        ctx.fillStyle = (x + y) % 2 ? "#111" : "#fff";
        ctx.fillRect(x * 16, y * 16, 16, 16);
      }
  });
  return t;
}

/** Registra la fuente de los carteles para el canvas (antes de crear texturas). */
export async function ensureCanvasFont() {
  if (typeof document === "undefined" || !("fonts" in document)) return;
  const faces = [
    new FontFace("Fredoka", "url(/fonts/fredoka-latin-600-normal.woff)", { weight: "600" }),
    new FontFace("Fredoka", "url(/fonts/fredoka-latin-700-normal.woff)", { weight: "700" }),
  ];
  const timeout = new Promise<void>((r) => setTimeout(r, 2500));
  await Promise.race([
    Promise.all(faces.map(async (f) => document.fonts.add(await f.load()))).then(() => undefined),
    timeout,
  ]).catch(() => undefined);
}

/** Letrero de madera con un título y una línea opcional (sierra, puentes, cumbre). */
export function woodSignTexture(title: string, sub?: string) {
  return make(512, 256, (ctx) => {
    ctx.fillStyle = "#7a5230";
    roundRect(ctx, 6, 6, 500, 244, 26);
    ctx.fill();
    ctx.strokeStyle = "#5a3a1f";
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.strokeStyle = "rgba(0,0,0,0.12)";
    ctx.lineWidth = 3;
    for (let y = 40; y < 240; y += 34) {
      ctx.beginPath();
      ctx.moveTo(24, y);
      ctx.lineTo(488, y + 6);
      ctx.stroke();
    }
    ctx.fillStyle = "#fff4df";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    fit(ctx, title, 700, 70, 450);
    ctx.fillText(title, 256, sub ? 100 : 128);
    if (sub) {
      fit(ctx, sub, 500, 40, 450);
      ctx.fillStyle = "#ffd9a0";
      ctx.fillText(sub, 256, 178);
    }
  });
}
