import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3"],
  experimental: {
    // Les photos passent par proxy.ts (mot de passe) : on autorise des envois de plusieurs Mo.
    proxyClientMaxBodySize: "40mb",
  },
};

export default nextConfig;
