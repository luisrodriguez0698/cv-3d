import type { MetadataRoute } from "next";
import { cv } from "@/data/cv";

/** Instalable como app: abre directo en el juego, a pantalla completa y en horizontal. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${cv.profile.name} · CV 3D`,
    short_name: "CV 3D Luis",
    description: "Conduce por mi CV en un mundo 3D.",
    start_url: "/drive",
    display: "fullscreen",
    orientation: "landscape",
    background_color: "#120f1d",
    theme_color: "#120f1d",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
