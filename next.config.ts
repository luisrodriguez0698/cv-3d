import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Las librerías 3D se transpilan como ESM; esto evita duplicar three en el bundle.
  transpilePackages: ["three"],
};

export default nextConfig;
