import type { Metadata } from "next";
import { codeToHtml } from "shiki";
import CodeShowcase from "@/components/lab/CodeShowcase";
import { SNIPPETS } from "@/data/snippets";

export const metadata: Metadata = {
  title: "Demo · Vitrina de código",
  description: "Fragmentos comentados de C# / .NET con EF Core multi-tenant, procedimientos de SQL Server, NestJS y Angular con signals.",
  alternates: { canonical: "/lab/codigo" },
};

/** El resaltado se genera al compilar: el navegador recibe HTML listo, sin JS extra. */
export default async function Page() {
  const highlighted = await Promise.all(
    SNIPPETS.map(async (s) => ({
      ...s,
      html: await codeToHtml(s.code, { lang: s.lang, theme: "github-dark-default" }),
    })),
  );
  return <CodeShowcase snippets={highlighted} />;
}
