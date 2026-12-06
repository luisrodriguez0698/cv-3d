/**
 * ─────────────────────────────────────────────────────────────
 *  CONTENIDO DEL CV — edita SOLO este archivo.
 *  Todo el sitio (mundo 3D, CV clásico, SEO) se alimenta de aquí.
 *  Busca "TODO" para ver lo que falta completar.
 * ─────────────────────────────────────────────────────────────
 */

export type SkillCategory = "frontend" | "backend" | "herramientas" | "blandas";
export type SkillLevel = 1 | 2 | 3 | 4 | 5;

export interface Profile {
  name: string;
  shortName: string;
  headline: string;
  /** Ruta dentro de /public. Si no existe la imagen, se muestran las iniciales. */
  photo: string | null;
  summary: string;
  location: string;
  email: string;
  linkedin: string | null;
  github: string | null;
  /** Ruta dentro de /public al CV en PDF. */
  cvPdf: string | null;
  education: { degree: string; school: string; years: string };
  yearsOfExperience: number;
}

export interface Project {
  id: string;
  title: string;
  description: string;
  technologies: string[];
  /** Rutas dentro de /public (o URLs absolutas). La primera es la portada. */
  images: string[];
  demoUrl: string | null;
  repoUrl: string | null;
  featured: boolean;
  /** Color de la valla publicitaria en el mundo 3D. */
  color: string;
}

export interface Experience {
  id: string;
  company: string;
  role: string;
  start: string;
  end: string | null; // null = actualidad
  achievements: string[];
  technologies: string[];
  /** Color del edificio en el mundo 3D. */
  color: string;
}

export interface Milestone {
  year: number;
  title: string;
  description: string;
  kind: "estudios" | "trabajo" | "curso" | "hito";
}

export interface Skill {
  name: string;
  category: SkillCategory;
  level: SkillLevel;
}

export interface CV {
  profile: Profile;
  projects: Project[];
  experience: Experience[];
  timeline: Milestone[];
  skills: Skill[];
}

export const cv: CV = {
  profile: {
    name: "Luis Eduardo Rodríguez Ramírez",
    shortName: "Luis Rodríguez",
    headline: "Desarrollador Full Stack · .NET · Angular · Next.js",
    photo: null, // TODO: copia tu foto a /public/foto.jpg y pon "/foto.jpg"
    summary:
      "Desarrollador Full Stack con más de 5 años creando aplicaciones web y móviles de alto rendimiento. " +
      "Lidero el frontend con Next.js, React y Angular, y construyo APIs REST con .NET (C#) y NestJS sobre SQL Server, " +
      "en arquitecturas multi-tenant para instituciones educativas de gran escala.", // TODO: ajusta a tu gusto
    location: "Tuxtla Gutiérrez, Chiapas, México",
    email: "luisrodriguez0698@gmail.com",
    linkedin: null, // TODO: "https://www.linkedin.com/in/tu-usuario"
    github: null, // TODO: "https://github.com/tu-usuario"
    cvPdf: null, // TODO: copia tu PDF a /public/cv-luis-rodriguez.pdf y pon "/cv-luis-rodriguez.pdf"
    education: {
      degree: "Licenciatura en Sistemas Computacionales",
      school: "Universidad Autónoma de Chiapas (UNACH)",
      years: "TODO", // TODO: p. ej. "2015 – 2019"
    },
    yearsOfExperience: 5,
  },

  // TODO: sustituye por tus proyectos reales (imágenes en /public/projects/).
  projects: [
    {
      id: "plataforma-multitenant",
      title: "TODO · Plataforma académica multi-tenant",
      description:
        "Ejemplo: portal para varias universidades sobre una sola base de código, con aislamiento de datos por tenant, " +
        "flujos de pago seguros y panel administrativo.",
      technologies: ["Next.js", "Angular", ".NET (C#)", "SQL Server", "Azure"],
      images: [],
      demoUrl: null,
      repoUrl: null,
      featured: true,
      color: "#ff6b5b",
    },
    {
      id: "repse",
      title: "TODO · Sistema de gestión REPSE",
      description:
        "Ejemplo: sistema transaccional de alto volumen para el cumplimiento REPSE, con auditoría estricta e integridad referencial.",
      technologies: ["Angular", "Tailwind CSS", ".NET (C#)", "SQL Server"],
      images: [],
      demoUrl: null,
      repoUrl: null,
      featured: true,
      color: "#4f8cff",
    },
    {
      id: "app-indicadores",
      title: "TODO · App móvil de indicadores",
      description: "Ejemplo: app Flutter multiplataforma con acceso seguro a indicadores en tiempo real.",
      technologies: ["Flutter", "Dart", ".NET (C#)", "SQL Server"],
      images: [],
      demoUrl: null,
      repoUrl: null,
      featured: false,
      color: "#22c38e",
    },
    {
      id: "landing-gsap",
      title: "TODO · Landings premium con GSAP",
      description: "Ejemplo: 3 landings (café de especialidad, SaaS con IA y resort boutique) con scroll narrativo, parallax, precios animados y microinteracciones.",
      technologies: ["Next.js", "Tailwind CSS", "GSAP"],
      images: [],
      demoUrl: "/lab/landing",
      repoUrl: null,
      featured: false,
      color: "#ffb020",
    },
    {
      id: "invitacion-web",
      title: "TODO · Invitaciones web interactivas",
      description: "Ejemplo: 3 invitaciones (boda, XV años y cumpleaños infantil) con cuenta regresiva, música, galería, agregar al calendario y confirmación por WhatsApp.",
      technologies: ["Next.js", "Tailwind CSS", "GSAP"],
      images: [],
      demoUrl: "/lab/invitacion",
      repoUrl: null,
      featured: false,
      color: "#c86bff",
    },
  ],

  experience: [
    {
      id: "ectotec",
      company: "ECTOTEC",
      role: "Desarrollador Full Stack",
      start: "Septiembre 2023",
      end: null,
      achievements: [
        "Liderazgo técnico y desarrollo frontend con Next.js y React para aplicaciones web modernas, modulares y de alto rendimiento, optimizando tiempos de renderizado.",
        "Diseño y arquitectura de interfaces altamente dinámicas con Angular (TS) y Tailwind CSS, priorizando accesibilidad y UX.",
        "Construcción de aplicaciones web complejas bajo esquemas multi-tenant y arquitecturas orientadas a servicios (REST APIs con .NET/C# y NestJS).",
        "Dirección técnica en proyectos estratégicos de gran escala (UVM, UDEM, Tec de Monterrey), garantizando flujos transaccionales seguros y optimización avanzada en SQL Server.",
      ],
      technologies: ["Next.js", "React", "Angular", "Tailwind CSS", ".NET (C#)", "NestJS", "Web API REST", "SQL Server", "Azure", "AWS"],
      color: "#ff6b5b",
    },
    {
      id: "high-tech",
      company: "HIGH TECH",
      role: "Desarrollador Full Stack",
      start: "Agosto 2022",
      end: "Septiembre 2023",
      achievements: [
        "Desarrollo integral de soluciones end-to-end con .NET y Angular, integrando Tailwind y Angular Material.",
        "Diseño y arquitectura de sistemas de información para la plataforma REPSE, en entornos transaccionales críticos de alto volumen.",
        "Modelado e implementación de estructuras relacionales optimizadas en SQL Server con alta disponibilidad, integridad referencial y auditoría estricta.",
      ],
      technologies: ["Angular", "Tailwind CSS", ".NET (C#)", "SQL Server", "API REST"],
      color: "#4f8cff",
    },
    {
      id: "siic",
      company: "SIIC",
      role: "Desarrollador Full Stack",
      start: "Agosto 2021",
      end: "Agosto 2022",
      achievements: [
        "Aplicaciones web versátiles con Angular y React, con componentes reutilizables en Bootstrap y Angular Material.",
        "Conceptualización, diseño y arquitectura de una app móvil multiplataforma con Flutter y Dart para acceso seguro a indicadores en tiempo real.",
        "Lógica de negocio en C# (.NET) y persistencia de datos complejos en SQL Server con alta concurrencia.",
      ],
      technologies: ["React", "Angular", "Flutter", "Dart", ".NET (C#)", "SQL Server", "API REST", "Tailwind"],
      color: "#22c38e",
    },
    {
      id: "guia-salud",
      company: "GUIA SALUD",
      role: "Desarrollador Full Stack",
      start: "Enero 2020",
      end: "Agosto 2021",
      achievements: [
        "Desarrollo y puesta en producción de portales web y aplicaciones del sector salud con alta disponibilidad y óptimo rendimiento.",
        "Experiencias de usuario responsivas con Tailwind, HTML5, CSS3 y JavaScript.",
        "Modelado de bases de datos concurrentes en MySQL y SQL Server, optimizando procedimientos almacenados de registros médicos.",
      ],
      technologies: [".NET (C#)", "PHP", "MySQL", "SQL Server", "JavaScript", "Tailwind", "Bootstrap", "HTML5", "CSS3"],
      color: "#ffb020",
    },
  ],

  timeline: [
    { year: 2019, title: "TODO · Egreso de la UNACH", description: "Licenciatura en Sistemas Computacionales. TODO: confirma el año.", kind: "estudios" },
    { year: 2020, title: "Primer rol Full Stack", description: "GUIA SALUD: portales del sector salud con .NET, PHP y MySQL.", kind: "trabajo" },
    { year: 2021, title: "Móvil y multiplataforma", description: "SIIC: app Flutter de indicadores en tiempo real.", kind: "trabajo" },
    { year: 2022, title: "Sistemas críticos", description: "HIGH TECH: plataforma REPSE de alto volumen transaccional.", kind: "trabajo" },
    { year: 2023, title: "Liderazgo técnico", description: "ECTOTEC: dirección técnica en proyectos para UVM, UDEM y Tec de Monterrey.", kind: "hito" },
    { year: 2025, title: "TODO · Curso o certificación", description: "TODO: añade cursos, certificaciones o hitos (Azure, AWS, IA…).", kind: "curso" },
  ],

  // Niveles estimados a partir del CV. TODO: ajústalos (1 = básico, 5 = experto).
  skills: [
    { name: "C# / .NET", category: "backend", level: 5 },
    { name: "SQL Server", category: "backend", level: 5 },
    { name: "NestJS", category: "backend", level: 4 },
    { name: "MySQL", category: "backend", level: 4 },
    { name: "PostgreSQL", category: "backend", level: 3 },
    { name: "API REST", category: "backend", level: 5 },
    { name: "Angular", category: "frontend", level: 5 },
    { name: "TypeScript", category: "frontend", level: 5 },
    { name: "React", category: "frontend", level: 4 },
    { name: "Next.js", category: "frontend", level: 4 },
    { name: "Tailwind CSS", category: "frontend", level: 5 },
    { name: "JavaScript", category: "frontend", level: 5 },
    { name: "HTML5 / CSS3", category: "frontend", level: 5 },
    { name: "Bootstrap", category: "frontend", level: 4 },
    { name: "PrimeNG", category: "frontend", level: 4 },
    { name: "Flutter", category: "frontend", level: 3 },
    { name: "Ionic", category: "frontend", level: 3 },
    { name: "Azure", category: "herramientas", level: 3 },
    { name: "AWS", category: "herramientas", level: 3 },
    { name: "GitHub", category: "herramientas", level: 4 },
    { name: "Figma", category: "herramientas", level: 3 },
    { name: "Photoshop", category: "herramientas", level: 3 },
    { name: "Claude / Cursor", category: "herramientas", level: 4 },
    { name: "Liderazgo técnico", category: "blandas", level: 4 },
    { name: "Comunicación", category: "blandas", level: 4 },
    { name: "Resolución de problemas", category: "blandas", level: 5 },
  ],
};

export const skillCategoryLabel: Record<SkillCategory, string> = {
  frontend: "Frontend & Móvil",
  backend: "Backend & Datos",
  herramientas: "Cloud & Herramientas",
  blandas: "Habilidades blandas",
};
