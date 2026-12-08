import type { Metadata } from "next";
import Link from "next/link";
import { cv, skillCategoryLabel, type SkillCategory } from "@/data/cv";

export const metadata: Metadata = {
  title: "CV clásico",
  description: `CV de ${cv.profile.name}: ${cv.profile.headline}. Experiencia, proyectos, trayectoria y skills.`,
  alternates: { canonical: "/cv" },
};

const categories: SkillCategory[] = ["frontend", "backend", "herramientas", "blandas"];

function Dots({ level }: { level: number }) {
  return (
    <span className="flex gap-1" aria-label={`Nivel ${level} de 5`} role="img">
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={`size-2 rounded-full ${i <= level ? "bg-coral print:bg-black" : "bg-ink/15"}`} />
      ))}
    </span>
  );
}

export default function ClassicCV() {
  const { profile, experience, projects, timeline, skills } = cv;
  const initials = profile.shortName
    .split(" ")
    .map((w) => w[0])
    .join("");

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: profile.name,
    jobTitle: profile.headline,
    email: `mailto:${profile.email}`,
    address: { "@type": "PostalAddress", addressLocality: profile.location },
    alumniOf: profile.education.school,
    sameAs: [profile.linkedin, profile.github].filter(Boolean),
    ...(profile.photo ? { image: profile.photo } : {}),
  };

  return (
    <div className="min-h-dvh bg-[#f7f3ec] text-ink print:bg-white">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />

      <nav className="no-print sticky top-0 z-10 border-b border-ink/10 bg-[#f7f3ec]/85 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-3">
          <Link href="/" className="font-display text-lg font-bold">
            ← Inicio
          </Link>
          <div className="flex gap-2">
            {profile.cvPdf && (
              <a href={profile.cvPdf} download className="rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-cream">
                Descargar PDF
              </a>
            )}
            <Link href="/lab" className="rounded-xl border border-ink/15 px-4 py-2 text-sm font-semibold">
              Laboratorio
            </Link>
            <Link href="/drive" className="rounded-xl bg-coral px-4 py-2 text-sm font-semibold text-white">
              Conducir 🚗
            </Link>
          </div>
        </div>
      </nav>

      <main className="mx-auto max-w-5xl px-6 py-12 print:py-0">
        {/* Cabecera */}
        <header className="flex flex-col gap-6 sm:flex-row sm:items-center">
          {profile.photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={profile.photo} alt={`Foto de ${profile.name}`} width={112} height={112} className="size-28 shrink-0 rounded-full object-cover ring-4 ring-coral/30 print:ring-0" />
          ) : (
            <div aria-hidden className="grid size-28 place-items-center rounded-full bg-linear-to-br from-coral to-sun font-display text-4xl font-bold text-white">
              {initials}
            </div>
          )}
          <div>
            <h1 className="font-display text-4xl font-bold sm:text-5xl">{profile.name}</h1>
            <p className="mt-1 text-lg text-ink/70">{profile.headline}</p>
            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink/70">
              <li>📍 {profile.location}</li>
              <li>
                ✉️ <a className="underline decoration-coral underline-offset-2" href={`mailto:${profile.email}`}>{profile.email}</a>
              </li>
              {profile.linkedin && (
                <li>
                  <a className="underline decoration-coral underline-offset-2" href={profile.linkedin} rel="me noopener" target="_blank">LinkedIn</a>
                </li>
              )}
              {profile.github && (
                <li>
                  <a className="underline decoration-coral underline-offset-2" href={profile.github} rel="me noopener" target="_blank">GitHub</a>
                </li>
              )}
            </ul>
          </div>
        </header>

        <p className="mt-8 max-w-3xl text-lg leading-relaxed text-ink/80">{profile.summary}</p>

        <div className="mt-12 grid gap-12 lg:grid-cols-[1fr_18rem] print:grid-cols-[1fr_14rem]">
          <div className="space-y-12">
            {/* Experiencia */}
            <section aria-labelledby="exp">
              <h2 id="exp" className="font-display text-2xl font-bold">Experiencia</h2>
              <ol className="mt-6 space-y-8 border-l-2 border-ink/10 pl-6">
                {experience.map((job) => (
                  <li key={job.id} className="relative break-inside-avoid">
                    <span className="absolute -left-[1.95rem] top-1.5 size-3.5 rounded-full ring-4 ring-[#f7f3ec]" style={{ background: job.color }} />
                    <h3 className="text-lg font-bold">
                      {job.role} · <span style={{ color: job.color }} className="print:text-black">{job.company}</span>
                    </h3>
                    <p className="text-sm text-ink/60">
                      {job.start} – {job.end ?? "Actualidad"}
                    </p>
                    <ul className="mt-3 list-disc space-y-1.5 pl-5 text-ink/80">
                      {job.achievements.map((a) => (
                        <li key={a}>{a}</li>
                      ))}
                    </ul>
                    <p className="mt-3 flex flex-wrap gap-1.5">
                      {job.technologies.map((t) => (
                        <span key={t} className="rounded-md bg-ink/5 px-2 py-0.5 text-xs font-semibold text-ink/70">{t}</span>
                      ))}
                    </p>
                  </li>
                ))}
              </ol>
            </section>

            {/* Proyectos */}
            <section aria-labelledby="proj" className="break-before-page">
              <h2 id="proj" className="font-display text-2xl font-bold">Proyectos</h2>
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                {projects.map((p) => (
                  <article key={p.id} className="break-inside-avoid rounded-2xl bg-white p-5 shadow-sm ring-1 ring-ink/5">
                    <div className="mb-3 h-1.5 w-12 rounded-full" style={{ background: p.color }} />
                    <h3 className="font-bold">
                      {p.title} {p.featured && <span className="ml-1 rounded bg-sun/20 px-1.5 py-0.5 text-xs text-[#9a6200]">Destacado</span>}
                    </h3>
                    <p className="mt-2 text-sm text-ink/70">{p.description}</p>
                    <p className="mt-3 flex flex-wrap gap-1.5">
                      {p.technologies.map((t) => (
                        <span key={t} className="rounded-md bg-ink/5 px-2 py-0.5 text-xs font-semibold text-ink/70">{t}</span>
                      ))}
                    </p>
                    {(p.demoUrl || p.repoUrl) && (
                      <p className="mt-3 flex gap-4 text-sm font-semibold">
                        {p.demoUrl && <a href={p.demoUrl} target="_blank" rel="noopener" className="text-coral underline">Demo</a>}
                        {p.repoUrl && <a href={p.repoUrl} target="_blank" rel="noopener" className="text-coral underline">Código</a>}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            </section>
          </div>

          <aside className="space-y-10">
            <section aria-labelledby="edu">
              <h2 id="edu" className="font-display text-2xl font-bold">Formación</h2>
              <p className="mt-4 font-semibold">{profile.education.degree}</p>
              <p className="text-sm text-ink/60">
                {profile.education.school} · {profile.education.years}
              </p>
            </section>

            <section aria-labelledby="skills">
              <h2 id="skills" className="font-display text-2xl font-bold">Skills</h2>
              {categories.map((cat) => (
                <div key={cat} className="mt-5 break-inside-avoid">
                  <h3 className="text-xs font-bold tracking-wider text-ink/50 uppercase">{skillCategoryLabel[cat]}</h3>
                  <ul className="mt-2 space-y-1.5">
                    {skills
                      .filter((s) => s.category === cat)
                      .map((s) => (
                        <li key={s.name} className="flex items-center justify-between gap-3 text-sm">
                          <span>{s.name}</span>
                          <Dots level={s.level} />
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </section>

            <section aria-labelledby="tray">
              <h2 id="tray" className="font-display text-2xl font-bold">Trayectoria</h2>
              <ol className="mt-4 space-y-4">
                {timeline.map((m) => (
                  <li key={`${m.year}-${m.title}`} className="break-inside-avoid">
                    <p className="font-display text-lg font-bold text-coral print:text-black">{m.year}</p>
                    <p className="font-semibold">{m.title}</p>
                    <p className="text-sm text-ink/60">{m.description}</p>
                  </li>
                ))}
              </ol>
            </section>
          </aside>
        </div>
      </main>
    </div>
  );
}
