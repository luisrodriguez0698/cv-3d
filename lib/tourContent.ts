import { cv } from "@/data/cv";
import { LAB_DEMOS } from "@/lib/labDemos";
import type { ZoneId } from "@/lib/world";

export interface TourStop {
  title: string;
  lines: string[];
  /** Panel que abre "Ver detalles". */
  panel: string;
}

const year = (d: string) => d.slice(0, 4);

/** Resumen de cada zona para el recorrido guiado (sale de data/cv.ts). */
export function tourStop(zone: ZoneId): TourStop {
  const { profile, projects, experience, skills, timeline } = cv;
  switch (zone) {
    case "proyectos":
      return {
        title: `${projects.length} proyectos destacados`,
        lines: projects.slice(0, 3).map((p) => `${p.title} — ${p.technologies.slice(0, 3).join(", ")}`),
        panel: `project:${projects[0]?.id ?? ""}`,
      };
    case "experiencia":
      return {
        title: `+${profile.yearsOfExperience} años de experiencia`,
        lines: experience.slice(0, 4).map((e) => `${e.role} · ${e.company} (${year(e.start)}–${e.end ? year(e.end) : "hoy"})`),
        panel: `experience:${experience[0]?.id ?? ""}`,
      };
    case "skills": {
      const top = [...skills].sort((a, b) => b.level - a.level).slice(0, 8);
      return {
        title: `${skills.length} skills`,
        lines: [top.map((s) => s.name).join(" · "), "Choca los bloques de la zona para ver el nivel de cada una."],
        panel: "skills",
      };
    }
    case "trayectoria":
      return {
        title: "Formación y trayectoria",
        lines: [`${profile.education.degree} — ${profile.education.school}`, ...timeline.slice(-2).map((m) => `${m.year} · ${m.title}`)],
        panel: "timeline",
      };
    case "lab":
      return {
        title: `Laboratorio: ${LAB_DEMOS.length} demos en vivo`,
        lines: ["Landings y invitaciones web con GSAP", "ERP completo, arquitectura backend y código C# / SQL / NestJS / Angular"],
        panel: "lab",
      };
    case "contacto":
      return {
        title: "¿Hablamos?",
        lines: [profile.email, profile.location, "Abre el buzón para escribirme o descargar mi CV."],
        panel: "contact",
      };
  }
}
