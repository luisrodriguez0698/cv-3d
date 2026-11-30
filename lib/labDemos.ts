/** Demos del Laboratorio: se muestran en /lab, en el panel del garaje 3D y en el CV clásico. */
export interface LabDemo {
  slug: string;
  title: string;
  tagline: string;
  description: string;
  tags: string[];
  color: string;
  emoji: string;
}

export const LAB_DEMOS: LabDemo[] = [
  {
    slug: "landing",
    title: "Landing premium",
    tagline: "Café Altura · Chiapas",
    description: "Landing de marca con scroll narrativo: texto dividido, parallax, sección horizontal fijada, contadores y microinteracciones.",
    tags: ["Next.js", "Tailwind", "GSAP ScrollTrigger", "SplitText"],
    color: "#c8743a",
    emoji: "☕",
  },
  {
    slug: "invitacion",
    title: "Invitación web",
    tagline: "Boda · Ana & Diego",
    description: "Invitación interactiva: sobre que se abre, cuenta regresiva en vivo, itinerario, ubicación y confirmación de asistencia con validación.",
    tags: ["React", "Tailwind", "GSAP", "Formularios"],
    color: "#c86b8a",
    emoji: "💌",
  },
  {
    slug: "dashboard",
    title: "Dashboard ERP",
    tagline: "Ventas · Inventario · Pedidos",
    description: "Panel administrativo con KPIs, gráficas SVG interactivas, tabla filtrable, estados accesibles y modo oscuro.",
    tags: ["Tailwind", "SVG", "Accesibilidad", "Modo oscuro"],
    color: "#257de0",
    emoji: "📊",
  },
  {
    slug: "codigo",
    title: "Vitrina de código",
    tagline: "C# · SQL Server · NestJS · Angular",
    description: "Fragmentos comentados de backend y frontend: multi-tenant con EF Core, procedimientos almacenados transaccionales, guards y signals.",
    tags: [".NET 9", "EF Core", "T-SQL", "NestJS", "Angular 20"],
    color: "#6a4ce2",
    emoji: "🧩",
  },
  {
    slug: "arquitectura",
    title: "Arquitectura y datos",
    tagline: "Del clic a la base de datos",
    description: "Diagrama animado del recorrido de una petición en una plataforma multi-tenant y modelo entidad-relación interactivo.",
    tags: ["Arquitectura", "SQL Server", "Multi-tenant", "GSAP MotionPath"],
    color: "#00a888",
    emoji: "🗄️",
  },
];
