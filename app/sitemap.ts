import type { MetadataRoute } from "next";
import { LAB_DEMOS } from "@/lib/labDemos";

const base = process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${base}/`, changeFrequency: "monthly", priority: 1 },
    { url: `${base}/cv`, changeFrequency: "monthly", priority: 0.9 },
    { url: `${base}/drive`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${base}/lab`, changeFrequency: "monthly", priority: 0.8 },
    ...LAB_DEMOS.map((d) => ({ url: `${base}/lab/${d.slug}`, changeFrequency: "monthly" as const, priority: 0.6 })),
  ];
}
