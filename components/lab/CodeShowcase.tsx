"use client";

import { useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import type { Snippet } from "@/data/snippets";

gsap.registerPlugin(useGSAP);

type Highlighted = Snippet & { html: string };

const GROUP_STYLE: Record<Snippet["group"], { color: string; icon: string }> = {
  "C# / .NET": { color: "#9b7bff", icon: "⚙️" },
  "SQL Server": { color: "#ff8a5b", icon: "🗄️" },
  NestJS: { color: "#ff5a7a", icon: "🛡️" },
  Angular: { color: "#ff4f6d", icon: "🅰️" },
};

export default function CodeShowcase({ snippets }: { snippets: Highlighted[] }) {
  const root = useRef<HTMLElement>(null);
  const [active, setActive] = useState(snippets[0]!.id);
  const [copied, setCopied] = useState(false);
  const current = snippets.find((s) => s.id === active) ?? snippets[0]!;
  const groups = [...new Set(snippets.map((s) => s.group))];

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from(".code-in", { y: 30, autoAlpha: 0, stagger: 0.08, duration: 0.7, ease: "power3.out" });
      });
    },
    { scope: root },
  );

  // Al cambiar de fragmento: las líneas entran en cascada.
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from(".snippet-meta > *", { x: -16, autoAlpha: 0, stagger: 0.05, duration: 0.4 });
        gsap.from(".code-body .line", { x: 12, autoAlpha: 0, stagger: 0.012, duration: 0.3, ease: "power2.out" });
      });
    },
    { scope: root, dependencies: [active] },
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(current.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* sin portapapeles */
    }
  };

  const style = GROUP_STYLE[current.group];

  return (
    <main ref={root} className="min-h-dvh bg-[#0d1117] px-4 pt-16 pb-32 text-[#e6edf3] sm:px-8">
      <header className="code-in mx-auto max-w-6xl">
        <p className="text-sm font-bold tracking-[0.25em] text-[#9b7bff] uppercase">Vitrina de código</p>
        <h1 className="mt-3 font-display text-4xl font-bold sm:text-6xl">Backend y frontend, por dentro</h1>
        <p className="mt-4 max-w-2xl text-[#9da7b3]">
          Patrones que uso a diario en plataformas multi-tenant: .NET y EF Core, SQL Server transaccional, NestJS y Angular moderno. Ejemplos escritos para este portafolio.
        </p>
      </header>

      <div className="mx-auto mt-10 grid max-w-6xl gap-6 lg:grid-cols-[17rem_1fr]">
        {/* Índice */}
        <nav aria-label="Fragmentos" className="code-in space-y-5">
          {groups.map((g) => (
            <div key={g}>
              <p className="mb-2 text-xs font-bold tracking-wider uppercase" style={{ color: GROUP_STYLE[g].color }}>
                {GROUP_STYLE[g].icon} {g}
              </p>
              <ul className="space-y-1">
                {snippets
                  .filter((s) => s.group === g)
                  .map((s) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => setActive(s.id)}
                        aria-current={s.id === active}
                        className={`w-full rounded-xl px-3 py-2 text-left text-sm transition ${s.id === active ? "bg-white/10 font-semibold text-white" : "text-[#9da7b3] hover:bg-white/5 hover:text-white"}`}
                      >
                        {s.title}
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </nav>

        {/* Fragmento activo */}
        <article className="code-in min-w-0">
          <div className="snippet-meta">
            <p className="text-sm font-bold" style={{ color: style.color }}>
              {current.group}
            </p>
            <h2 className="mt-1 font-display text-3xl font-bold">{current.title}</h2>
            <p className="mt-2 max-w-3xl text-[#9da7b3]">{current.summary}</p>
            <ul className="mt-4 grid gap-2 sm:grid-cols-3">
              {current.points.map((p) => (
                <li key={p} className="rounded-xl bg-white/5 p-3 text-sm text-[#c9d1d9] ring-1 ring-white/10">
                  <span style={{ color: style.color }}>▹ </span>
                  {p}
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-6 overflow-hidden rounded-2xl ring-1 ring-white/10">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-[#161b22] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <span className="size-3 rounded-full bg-[#ff5f57]" />
                <span className="size-3 rounded-full bg-[#febc2e]" />
                <span className="size-3 rounded-full bg-[#28c840]" />
                <span className="ml-3 truncate font-mono text-xs text-[#9da7b3]">{current.file}</span>
              </div>
              <button type="button" onClick={copy} className="rounded-lg px-2.5 py-1 text-xs font-semibold text-[#c9d1d9] ring-1 ring-white/15 hover:bg-white/10">
                {copied ? "✓ Copiado" : "Copiar"}
              </button>
            </div>
            <div
              key={current.id}
              className="code-body max-h-[70vh] overflow-auto text-[13px] leading-relaxed [&_pre]:!bg-[#0d1117] [&_pre]:p-5 [&_code]:font-mono"
              dangerouslySetInnerHTML={{ __html: current.html }}
            />
          </div>
        </article>
      </div>
    </main>
  );
}
