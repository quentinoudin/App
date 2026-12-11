import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3"],
  // En mode dev, autorise l'ouverture depuis un téléphone du même Wi-Fi (http://192.168.x.x:3030).
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*", "*.local"],
  experimental: {
    // Les photos passent par proxy.ts (mot de passe) : on autorise des envois de plusieurs Mo.
    proxyClientMaxBodySize: "40mb",
  },
};

export default nextConfig;
