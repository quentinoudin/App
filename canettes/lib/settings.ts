import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./paths";

/**
 * Réglages modifiables depuis la page /reglages (clés API, modèle, mot de passe).
 * Stockés dans DATA_DIR/settings.json, jamais dans Git.
 * Une valeur saisie dans la page prime sur celle d'une variable d'environnement.
 */

export const SETTINGS = [
  { name: "ANTHROPIC_API_KEY", label: "Clé Anthropic (Claude)", secret: true, help: "console.anthropic.com → API Keys", url: "https://console.anthropic.com/settings/keys" },
  { name: "GEMINI_API_KEY", label: "Clé Google Gemini", secret: true, help: "aistudio.google.com → Get API key", url: "https://aistudio.google.com/apikey" },
  { name: "DASHSCOPE_API_KEY", label: "Clé Alibaba Qwen (DashScope)", secret: true, help: "Model Studio, région internationale → API Key", url: "https://modelstudio.console.alibabacloud.com" },
  { name: "DEEPSEEK_API_KEY", label: "Clé DeepSeek", secret: true, help: "platform.deepseek.com → API keys", url: "https://platform.deepseek.com/api_keys" },
  { name: "MODELE_BASE", label: "Modèle utilisé pour la collection", secret: false, help: "", url: "" },
  { name: "APP_PASSWORD", label: "Mot de passe de l'application", secret: true, help: "Demandé par le navigateur à chaque nouvel appareil. Identifiant : n'importe quoi.", url: "" },
  { name: "PUBLIC_URL", label: "Adresse publique du site", secret: false, help: "Pour les liens dans l'export Excel, ex. https://canettes.mondomaine.fr", url: "" },
] as const;

export type SettingName = (typeof SETTINGS)[number]["name"];

const FILE = path.join(DATA_DIR, "settings.json");

let cache: { mtimeMs: number; values: Partial<Record<SettingName, string>> } | null = null;

function readFile(): Partial<Record<SettingName, string>> {
  try {
    const { mtimeMs } = fs.statSync(FILE);
    if (cache && cache.mtimeMs === mtimeMs) return cache.values;
    const values = JSON.parse(fs.readFileSync(FILE, "utf8"));
    cache = { mtimeMs, values };
    return values;
  } catch {
    return {};
  }
}

/** Valeur d'un réglage : page Réglages d'abord, puis variable d'environnement. */
export function getSetting(name: string): string | undefined {
  const fromFile = (readFile() as Record<string, string | undefined>)[name];
  return fromFile || process.env[name] || undefined;
}

export function settingSource(name: SettingName): "page" | "env" | null {
  if (readFile()[name]) return "page";
  if (process.env[name]) return "env";
  return null;
}

/** Enregistre des réglages ; une chaîne vide efface la valeur saisie dans la page. */
export function saveSettings(patch: Partial<Record<SettingName, string>>) {
  const values = { ...readFile() };
  for (const s of SETTINGS) {
    if (!(s.name in patch)) continue;
    const v = patch[s.name]?.trim();
    if (v) values[s.name] = v;
    else delete values[s.name];
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(values, null, 2), { mode: 0o600 });
  cache = null;
}

/** Affichage sans révéler la clé : « ••••a1b2 ». */
export function mask(value: string | undefined): string | null {
  if (!value) return null;
  return value.length <= 8 ? "••••" : `••••${value.slice(-4)}`;
}

/** État des réglages, sans jamais renvoyer une clé en clair. */
export function settingsState() {
  return SETTINGS.map((s) => {
    const value = getSetting(s.name);
    return {
      name: s.name,
      label: s.label,
      help: s.help,
      url: s.url,
      secret: s.secret,
      source: settingSource(s.name),
      display: s.secret ? mask(value) : (value ?? null),
    };
  });
}
