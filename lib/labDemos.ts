/** Demos del Laboratorio: se muestran en /lab, en el panel del garaje 3D y en el CV clásico. */
export type LabCategory = "Landings" | "Invitaciones" | "Apps y backend";

export interface LabDemo {
  slug: string;
  category: LabCategory;
  title: string;
  tagline: string;
  description: string;
  tags: string[];
  color: string;
  emoji: string;
}

export const LAB_CATEGORIES: LabCategory[] = ["Landings", "Invitaciones", "Apps y backend"];

export const LAB_DEMOS: LabDemo[] = [
  {
    slug: "landing",
    category: "Landings",
    title: "Café Altura",
    tagline: "Marca de café de especialidad",
    description: "Scroll narrativo con texto dividido, parallax de montañas, sección horizontal fijada, contadores y carrito animado.",
    tags: ["Next.js", "Tailwind", "GSAP ScrollTrigger", "SplitText"],
    color: "#c8743a",
    emoji: "☕",
  },
  {
    slug: "landing-saas",
    category: "Landings",
    title: "Nébula",
    tagline: "Producto SaaS con IA",
    description: "Landing oscura de producto: dashboard flotante con parallax al ratón, bento con foco luminoso, precios mensual/anual animados y FAQ.",
    tags: ["Next.js", "Tailwind", "GSAP", "Glassmorphism"],
    color: "#7c5cff",
    emoji: "🪐",
  },
  {
    slug: "landing-resort",
    category: "Landings",
    title: "Selva Alta",
    tagline: "Resort boutique en la selva",
    description: "Landing de lujo: titular revelado con máscara, buscador de disponibilidad, carrusel de suites arrastrable y experiencias apiladas al hacer scroll.",
    tags: ["Next.js", "Tailwind", "GSAP", "Tipografía editorial"],
    color: "#2f6b4f",
    emoji: "🌿",
  },
  {
    slug: "invitacion",
    category: "Invitaciones",
    title: "Boda Ana & Diego",
    tagline: "Invitación de boda",
    description: "Sobre que se abre en 3D, pétalos, cuenta regresiva en vivo, itinerario dibujado con el scroll y confirmación con validación.",
    tags: ["React", "Tailwind", "GSAP", "Formularios"],
    color: "#c86b8a",
    emoji: "💌",
  },
  {
    slug: "invitacion-xv",
    category: "Invitaciones",
    title: "XV años Valentina",
    tagline: "Invitación de quince años",
    description: "Telón que se abre, destellos dorados, caja de música, galería, padrinos, código de vestimenta, agregar al calendario y confirmación por WhatsApp.",
    tags: ["React", "Web Audio", "GSAP", "Archivo .ics"],
    color: "#b8860b",
    emoji: "👑",
  },
  {
    slug: "invitacion-infantil",
    category: "Invitaciones",
    title: "Mateo cumple 5",
    tagline: "Cumpleaños infantil de dinosaurios",
    description: "Revienta los globos para descubrir la sorpresa, dinosaurio animado, confeti, cuenta regresiva, calendario y confirmación por WhatsApp.",
    tags: ["React", "GSAP", "Minijuego", "Archivo .ics"],
    color: "#22c38e",
    emoji: "🦖",
  },
  {
    slug: "dashboard",
    category: "Apps y backend",
    title: "NorteERP",
    tagline: "Ventas · Pedidos · Inventario · Facturación",
    description: "ERP con 6 módulos conectados: KPIs, gráficas SVG, pedidos con seguimiento, inventario, clientes, facturas CFDI y ajustes, con modo oscuro.",
    tags: ["Tailwind", "SVG", "Estado compartido", "Accesibilidad"],
    color: "#257de0",
    emoji: "📊",
  },
  {
    slug: "codigo",
    category: "Apps y backend",
    title: "Vitrina de código",
    tagline: "C# · SQL Server · NestJS · Angular",
    description: "Fragmentos comentados de backend y frontend: multi-tenant con EF Core, procedimientos almacenados transaccionales, guards y signals.",
    tags: [".NET 9", "EF Core", "T-SQL", "NestJS", "Angular 20"],
    color: "#6a4ce2",
    emoji: "🧩",
  },
  {
    slug: "arquitectura",
    category: "Apps y backend",
    title: "Arquitectura y datos",
    tagline: "Del clic a la base de datos",
    description: "Diagrama animado del recorrido de una petición en una plataforma multi-tenant y modelo entidad-relación interactivo.",
    tags: ["Arquitectura", "SQL Server", "Multi-tenant", "GSAP MotionPath"],
    color: "#00a888",
    emoji: "🗄️",
  },
];

export const demoBySlug = (slug: string) => LAB_DEMOS.find((d) => d.slug === slug);
