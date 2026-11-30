import { ImageResponse } from "next/og";
import { cv } from "@/data/cv";

export const alt = `${cv.profile.name} — CV interactivo 3D`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  const { profile } = cv;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: 80,
          background: "linear-gradient(135deg, #120f1d 0%, #2a1f3d 55%, #ff6b5b 140%)",
          color: "#fff6ea",
        }}
      >
        <div style={{ fontSize: 30, color: "#ffb020", display: "flex" }}>CV interactivo · conduce por mi experiencia 🚗</div>
        <div style={{ fontSize: 84, fontWeight: 800, marginTop: 20, lineHeight: 1.05, display: "flex" }}>{profile.name}</div>
        <div style={{ fontSize: 38, marginTop: 24, opacity: 0.85, display: "flex" }}>{profile.headline}</div>
        <div style={{ display: "flex", gap: 16, marginTop: 48 }}>
          {["#ff6b5b", "#4f8cff", "#22c38e", "#ffb020", "#c86bff", "#18c1d6"].map((c) => (
            <div key={c} style={{ width: 64, height: 14, borderRadius: 7, background: c }} />
          ))}
        </div>
      </div>
    ),
    size,
  );
}
