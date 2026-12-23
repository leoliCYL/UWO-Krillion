import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // The core package ships TypeScript source; let Next compile it.
  transpilePackages: ["@darkhorse/core"],
  // Monorepo: trace files from the repository root so Vercel bundles workspace packages.
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  turbopack: { root: path.join(import.meta.dirname, "../..") },
  poweredByHeader: false,
};

export default nextConfig;
