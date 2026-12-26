import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3", "ffmpeg-static"],
  // Le projet est ce dossier, même si un package-lock.json traîne dans un dossier parent.
  outputFileTracingRoot: process.cwd(),
  turbopack: { root: process.cwd() },
  // En mode dev, autorise l'ouverture depuis un téléphone du même Wi-Fi (http://192.168.x.x:3030).
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*", "*.local"],
  experimental: {
    // Photos et vidéos (habillage) passent par proxy.ts (mot de passe) : on autorise les gros envois.
    proxyClientMaxBodySize: "600mb",
  },
};

export default nextConfig;
