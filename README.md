# CV 3D — Luis Eduardo Rodríguez Ramírez

CV interactivo: conduce un coche por una isla 3D donde cada zona muestra una parte del CV
(proyectos, experiencia, skills, trayectoria y contacto), más un **Laboratorio** con demos en vivo
y un **CV clásico** para lectura rápida, SEO e impresión.

**Stack:** Next.js 16 (App Router) · React 19 · TypeScript estricto · Tailwind CSS 4 · three.js +
React Three Fiber + drei · Rapier (física) · postprocessing · zustand · GSAP · Shiki.

## Rutas

| Ruta | Qué es |
|---|---|
| `/` | Portada animada con GSAP |
| `/drive` | Mundo 3D (teclado, ratón y controles táctiles) |
| `/cv` | CV clásico, responsive e imprimible |
| `/lab` | Laboratorio de demos |
| `/lab/landing` | Landing premium con ScrollTrigger, parallax y scroll horizontal |
| `/lab/invitacion` | Invitación web: sobre animado, cuenta regresiva y confirmación |
| `/lab/dashboard` | Dashboard ERP con gráficas SVG, filtros y modo oscuro |
| `/lab/codigo` | Vitrina de código C# / SQL Server / NestJS / Angular |
| `/lab/arquitectura` | Recorrido animado de una petición y modelo entidad-relación |

## Editar el contenido

- **CV:** todo vive en [`data/cv.ts`](data/cv.ts). Busca `TODO` para ver lo que falta.
  Las vallas, edificios, bloques de skills e hitos del mundo 3D se generan solos a partir de ahí.
- **Foto:** copia tu imagen a `public/foto.jpg` y pon `photo: "/foto.jpg"`.
- **CV en PDF:** copia el archivo a `public/cv-luis-rodriguez.pdf` y pon `cvPdf: "/cv-luis-rodriguez.pdf"`.
- **Imágenes de proyectos:** en `public/projects/` y referéncialas en `images` de cada proyecto.
- **Código de la vitrina:** [`data/snippets.ts`](data/snippets.ts).
- **Demos del Laboratorio:** catálogo en [`lib/labDemos.ts`](lib/labDemos.ts).

## Desarrollo

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # build de producción
npm run typecheck  # tsc --noEmit
```

Herramienta de pruebas: `/drive?debug` expone el estado del juego en `window.__cv` desde la consola.

## Controles

| Acción | Teclado | Móvil |
|---|---|---|
| Acelerar / frenar | W / S o ↑ / ↓ | Joystick arriba / abajo |
| Girar | A / D o ← / → | Joystick a los lados |
| Derrapar | Espacio | Botón «Derrape» |
| Ver información | E | Botón «Toca · …» |
| Anterior / siguiente en un panel | ← / → o A / D | Deslizar el panel |
| Enderezar | R | Botón «R» |

## Subir a GitHub

```bash
git init
git add .
git commit -m "CV 3D interactivo"
git branch -M main
git remote add origin https://github.com/<tu-usuario>/<tu-repo>.git
git push -u origin main
```

## Despliegue (más adelante)

En Vercel: *Add New Project* → importar el repositorio → *Deploy*. No requiere configuración.
Opcional: dominio propio y variable `NEXT_PUBLIC_SITE_URL=https://tu-dominio.com` para las URLs de SEO.

> TypeScript está fijado en la v6 porque `next build` necesita la API de JS de TypeScript
> (la v7 nativa todavía no la incluye).
