import { getSetting } from "./settings";

/**
 * Les modèles d'IA que l'application sait interroger.
 *
 * - `apiModel` : identifiant exact chez le fournisseur. Les noms changent
 *   souvent : si un fournisseur répond « modèle inconnu », corrige-le ici
 *   ou via la variable d'environnement indiquée dans `envModel`.
 * - `price` : dollars par million de jetons (entrée / sortie), tels que publiés
 *   au moment de l'écriture. Indicatifs : sert à estimer les coûts dans le
 *   comparatif. Les prix Claude viennent de la grille Anthropic ; ceux de
 *   Gemini, Qwen et DeepSeek de sites tiers, à vérifier.
 */

export type Provider = "anthropic" | "gemini" | "qwen" | "deepseek";

export type ModelDef = {
  id: string;
  label: string;
  provider: Provider;
  apiModel: string;
  envModel?: string;
  price: { input: number; output: number };
  /** Plus c'est haut, plus le modèle est réputé fort (sert à départager). */
  tier: number;
  note?: string;
};

export const MODELS: ModelDef[] = [
  {
    id: "claude-haiku-5-5",
    label: "Claude Haiku 5.5",
    provider: "anthropic",
    apiModel: "claude-haiku-5-5",
    price: { input: 0.1, output: 0.5 },
    tier: 2,
  },
  {
    id: "claude-sonnet-5-5",
    label: "Claude Sonnet 5.5",
    provider: "anthropic",
    apiModel: "claude-sonnet-5-5",
    price: { input: 2, output: 10 },
    tier: 4,
  },
  {
    id: "claude-opus-5-5",
    label: "Claude Opus 5.5",
    provider: "anthropic",
    apiModel: "claude-opus-5-5",
    price: { input: 4, output: 20 },
    tier: 5,
  },
  {
    id: "gemini-flash-lite",
    label: "Gemini Flash-Lite",
    provider: "gemini",
    apiModel: "gemini-3.5-flash-lite",
    envModel: "GEMINI_FLASH_LITE_MODEL",
    price: { input: 0.3, output: 2.5 },
    tier: 1,
    note: "Gratuit dans les quotas de l'offre gratuite (données utilisées par Google).",
  },
  {
    id: "gemini-flash",
    label: "Gemini Flash",
    provider: "gemini",
    apiModel: "gemini-3.8-flash",
    envModel: "GEMINI_FLASH_MODEL",
    price: { input: 1.5, output: 7.5 },
    tier: 3,
  },
  {
    id: "qwen-vl-flash",
    label: "Qwen3-VL Flash",
    provider: "qwen",
    apiModel: "qwen3-vl-flash",
    envModel: "QWEN_VL_FLASH_MODEL",
    price: { input: 0.05, output: 0.4 },
    tier: 1,
    note: "Prix estimé, à vérifier sur Alibaba Model Studio.",
  },
  {
    id: "qwen-vl-plus",
    label: "Qwen3-VL Plus",
    provider: "qwen",
    apiModel: "qwen3-vl-plus",
    envModel: "QWEN_VL_PLUS_MODEL",
    price: { input: 0.143, output: 1.434 },
    tier: 2,
  },
  {
    id: "deepseek-flash",
    label: "DeepSeek Flash (vision)",
    provider: "deepseek",
    apiModel: "deepseek-flash",
    envModel: "DEEPSEEK_MODEL",
    price: { input: 0.3, output: 1.2 },
    tier: 1,
    note: "Expérimental : vision récente, images en basse résolution. Prix non vérifié.",
  },
];

/** Variable d'environnement contenant la clé API de chaque fournisseur. */
export const PROVIDER_KEYS: Record<Provider, { env: string; label: string; url: string }> = {
  anthropic: { env: "ANTHROPIC_API_KEY", label: "Anthropic (Claude)", url: "https://console.anthropic.com" },
  gemini: { env: "GEMINI_API_KEY", label: "Google AI Studio (Gemini)", url: "https://aistudio.google.com/apikey" },
  qwen: { env: "DASHSCOPE_API_KEY", label: "Alibaba Model Studio (Qwen)", url: "https://modelstudio.console.alibabacloud.com" },
  deepseek: { env: "DEEPSEEK_API_KEY", label: "DeepSeek", url: "https://platform.deepseek.com" },
};

export function getModel(id: string): ModelDef | undefined {
  return MODELS.find((m) => m.id === id);
}

export function apiModelName(m: ModelDef): string {
  return (m.envModel && getSetting(m.envModel)) || m.apiModel;
}

export function isAvailable(m: ModelDef): boolean {
  if (process.env.AI_MOCK === "1") return true;
  return Boolean(getSetting(PROVIDER_KEYS[m.provider].env));
}

export function costUsd(m: ModelDef, inputTokens: number, outputTokens: number): number {
  return (inputTokens * m.price.input + outputTokens * m.price.output) / 1_000_000;
}

/** Modèle utilisé par l'application pour analyser les canettes. */
export function baseModel(): ModelDef {
  const id = getSetting("MODELE_BASE") ?? getSetting("CLAUDE_MODEL") ?? "claude-opus-5-5";
  return getModel(id) ?? getModel("claude-opus-5-5")!;
}

/** Infos affichées dans l'interface de test (sans les clés elles-mêmes). */
export function modelInfos() {
  return MODELS.map((m) => ({
    id: m.id,
    label: m.label,
    provider: m.provider,
    price: m.price,
    tier: m.tier,
    note: m.note ?? null,
    available: isAvailable(m),
    keyEnv: PROVIDER_KEYS[m.provider].env,
    keyUrl: PROVIDER_KEYS[m.provider].url,
  }));
}
