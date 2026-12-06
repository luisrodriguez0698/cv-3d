import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** Icono para "Agregar a inicio" en iPhone (PNG, iOS no usa SVG). */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#120f1d", fontSize: 110 }}>
        🏎️
      </div>
    ),
    size,
  );
}
