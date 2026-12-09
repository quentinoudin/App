import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import { z } from "zod";
import { ModelDef, PROVIDER_KEYS, apiModelName, costUsd } from "./models";
import { Extraction, ExtractionSchema } from "./schema";
import { getSetting } from "./settings";

export const SYSTEM_PROMPT = `Tu es un expert des canettes Coca-Cola de collection (toutes marques Coca-Cola : Coke, Diet Coke, Coca-Cola Zero, Light, Life, etc.), dans le monde entier et à toutes les époques.

On te montre plusieurs photos d'UNE SEULE canette (différents angles, dessus, dessous). Remplis la fiche de cette canette.

Méthode :
- Lis attentivement tous les textes, dans toutes les langues : mentions légales, adresse de l'embouteilleur, numéro de série du type "3/12", hashtags, dates.
- Le pays se déduit de la langue, de l'embouteilleur, des mentions légales (ex. "Coca-Cola HBC", "Coca-Cola Europacific Partners", "日本コカ・コーラ"), du symbole de recyclage ou de consigne, et du préfixe du code-barres (400-440 Allemagne, 300-379 France, 45/49 Japon, 0-1 USA/Canada, 750 Mexique, 500-509 Royaume-Uni, 840-849 Espagne, 800-839 Italie…). Attention : le préfixe GS1 indique où le code a été enregistré, pas toujours le pays de vente.
- Les collections : identifie la licence ou l'événement (Marvel, Star Wars, Disney, Pixar, Coupe du Monde FIFA, UEFA Euro, Jeux Olympiques, Noël/ours polaires, Share a Coke/prénoms, Coca-Cola Creations, Coke Studio, anniversaires de la marque…). Donne la série précise avec l'année, le personnage ou sujet représenté, et le numéro dans la série s'il est imprimé.
- Le format : "Slim / Sleek" pour les canettes hautes et fines (souvent 250-330 ml), "Mini" pour 150-200 ml, "Grand format" pour 450-500 ml.
- La date de péremption est souvent imprimée sous la canette ou sur le haut.
- N'invente rien. Si une information n'est pas visible et que tu ne peux pas la déduire avec une bonne certitude, mets null et ajoute le champ dans champs_incertains.
- Si un angle de vue important manque (ex. le dessous, pour la date), dis-le dans remarques.

Cohérence de la collection : on te donne les libellés déjà utilisés dans la collection. Quand ta réponse correspond à l'un d'eux, réutilise EXACTEMENT le même libellé (même orthographe, mêmes majuscules), pour que les canettes se regroupent bien. N'en crée un nouveau que si aucun ne correspond.`;

export type Vocabulary = { collections: string[]; series: string[]; gouts: string[]; pays: string[] };

export type ImageInput = { base64: string; mediaType: "image/jpeg" | "image/png" | "image/webp" };

export type RunResult = {
  extraction: Extraction;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  durationMs: number;
};

export class ExtractionError extends Error {}

export function vocabularyText(v: Vocabulary, barcode: string | null): string {
  const list = (label: string, items: string[]) =>
    `${label} : ${items.length ? items.slice(0, 300).join(" | ") : "(aucun pour l'instant)"}`;
  const lines = [
    "Libellés déjà utilisés dans la collection :",
    list("Collections", v.collections),
    list("Séries", v.series),
    list("Goûts", v.gouts),
    list("Pays", v.pays),
  ];
  if (barcode) lines.push(`\nCode-barres lu automatiquement par le téléphone (fiable) : ${barcode}`);
  lines.push("\nRemplis la fiche de cette canette.");
  return lines.join("\n");
}

/** Analyse les photos avec le modèle demandé et renvoie la fiche, les jetons consommés et le coût. */
export async function runModel(
  model: ModelDef,
  images: ImageInput[],
  vocab: Vocabulary,
  barcode: string | null,
): Promise<RunResult> {
  if (!images.length) throw new ExtractionError("Aucune photo reçue.");
  const start = Date.now();
  let r: { extraction: Extraction; inputTokens: number; outputTokens: number };

  if (process.env.AI_MOCK === "1") {
    r = await mockRun(model, barcode);
  } else {
    const key = getSetting(PROVIDER_KEYS[model.provider].env);
    if (!key) throw new ExtractionError(`Clé ${PROVIDER_KEYS[model.provider].env} manquante.`);
    const prompt = vocabularyText(vocab, barcode);
    switch (model.provider) {
      case "anthropic":
        r = await runAnthropic(model, images, prompt, key);
        break;
      case "gemini":
        r = await runGemini(model, images, prompt, key);
        break;
      case "qwen":
        r = await runOpenAICompatible(model, images, prompt, key, process.env.DASHSCOPE_BASE_URL ?? "https://dashscope-intl.aliyuncs.com/compatible-mode/v1");
        break;
      case "deepseek":
        r = await runOpenAICompatible(model, images, prompt, key, process.env.DEEPSEEK_BASE_URL ?? "https://api.deepseek.com");
        break;
    }
  }

  return {
    extraction: cleanExtraction(r.extraction),
    inputTokens: r.inputTokens,
    outputTokens: r.outputTokens,
    costUsd: costUsd(model, r.inputTokens, r.outputTokens),
    durationMs: Date.now() - start,
  };
}

// ---------------------------------------------------------------- Claude

let anthropic: { key: string; client: Anthropic } | null = null;

async function runAnthropic(model: ModelDef, images: ImageInput[], prompt: string, apiKey: string) {
  if (anthropic?.key !== apiKey) anthropic = { key: apiKey, client: new Anthropic({ apiKey }) };
  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    ...images.map(
      (img): Anthropic.Beta.BetaImageBlockParam => ({
        type: "image",
        source: { type: "base64", media_type: img.mediaType, data: img.base64 },
      }),
    ),
    { type: "text", text: prompt },
  ];
  // Relance automatique sur un modèle de secours si un filtre de sécurité
  // refuse la requête (non disponible sur Haiku).
  const fallback = model.apiModel.includes("haiku")
    ? {}
    : { betas: ["server-side-fallback-2026-07-01" as const], fallbacks: "default" as const };

  let response;
  try {
    response = await anthropic.client.beta.messages.parse({
      model: apiModelName(model),
      max_tokens: 16000,
      ...fallback,
      system: SYSTEM_PROMPT,
      output_config: { effort: "medium", format: betaZodOutputFormat(ExtractionSchema) },
      messages: [{ role: "user", content }],
    });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) throw new ExtractionError("Clé API Anthropic invalide.");
    if (error instanceof Anthropic.RateLimitError) throw new ExtractionError("Trop de demandes d'un coup, réessaie dans une minute.");
    if (error instanceof Anthropic.APIError) throw new ExtractionError(`Erreur Claude (${error.status ?? "réseau"}) : ${error.message}`);
    throw error;
  }
  if (response.stop_reason === "refusal") throw new ExtractionError("Le modèle a refusé d'analyser ces photos.");
  if (response.stop_reason === "max_tokens" || !response.parsed_output) throw new ExtractionError("Réponse incomplète.");
  return {
    extraction: response.parsed_output,
    inputTokens:
      response.usage.input_tokens +
      (response.usage.cache_read_input_tokens ?? 0) +
      (response.usage.cache_creation_input_tokens ?? 0),
    outputTokens: response.usage.output_tokens,
  };
}

// ---------------------------------------------------------------- Gemini

const JSON_SCHEMA = z.toJSONSchema(ExtractionSchema, { target: "draft-2020-12" });

async function runGemini(model: ModelDef, images: ImageInput[], prompt: string, apiKey: string) {
  const ai = new GoogleGenAI({ apiKey });
  let response;
  try {
    response = await ai.models.generateContent({
      model: apiModelName(model),
      contents: [
        {
          role: "user",
          parts: [...images.map((img) => ({ inlineData: { mimeType: img.mediaType, data: img.base64 } })), { text: prompt }],
        },
      ],
      config: {
        systemInstruction: SYSTEM_PROMPT,
        responseMimeType: "application/json",
        responseJsonSchema: JSON_SCHEMA,
      },
    });
  } catch (error) {
    throw new ExtractionError(`Erreur Gemini : ${error instanceof Error ? error.message : String(error)}`);
  }
  const u = response.usageMetadata;
  return {
    extraction: parseJson(response.text ?? ""),
    inputTokens: u?.promptTokenCount ?? 0,
    // Les jetons de réflexion sont facturés comme de la sortie.
    outputTokens: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0),
  };
}

// ------------------------------------------- Qwen / DeepSeek (API compatible OpenAI)

async function runOpenAICompatible(model: ModelDef, images: ImageInput[], prompt: string, apiKey: string, baseURL: string) {
  const client = new OpenAI({ apiKey, baseURL });
  let response;
  try {
    response = await client.chat.completions.create({
      model: apiModelName(model),
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: `${SYSTEM_PROMPT}\n\nRéponds UNIQUEMENT avec un objet JSON valide qui respecte ce schéma JSON :\n${JSON.stringify(JSON_SCHEMA)}`,
        },
        {
          role: "user",
          content: [
            ...images.map((img) => ({
              type: "image_url" as const,
              image_url: { url: `data:${img.mediaType};base64,${img.base64}` },
            })),
            { type: "text" as const, text: prompt },
          ],
        },
      ],
    });
  } catch (error) {
    const status = error instanceof OpenAI.APIError ? ` (${error.status})` : "";
    throw new ExtractionError(`Erreur ${model.label}${status} : ${error instanceof Error ? error.message : String(error)}`);
  }
  return {
    extraction: parseJson(response.choices[0]?.message?.content ?? ""),
    inputTokens: response.usage?.prompt_tokens ?? 0,
    outputTokens: response.usage?.completion_tokens ?? 0,
  };
}

/** Lit la réponse JSON d'un modèle et vérifie qu'elle respecte la fiche. */
export function parseJson(text: string): Extraction {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  let data: unknown;
  try {
    data = JSON.parse(cleaned);
  } catch {
    throw new ExtractionError("Le modèle n'a pas renvoyé de JSON valide.");
  }
  const parsed = ExtractionSchema.safeParse(data);
  if (!parsed.success) {
    const champs = [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? "?")))].join(", ");
    throw new ExtractionError(`Fiche mal formée (champs : ${champs}).`);
  }
  return parsed.data;
}

/** Petites normalisations que le schéma ne peut pas imposer. */
export function cleanExtraction(x: Extraction): Extraction {
  const trim = (s: string | null) => (s === null ? null : s.trim() || null);
  return {
    ...x,
    collection: trim(x.collection),
    serie: trim(x.serie),
    personnage_ou_sujet: trim(x.personnage_ou_sujet),
    pays: trim(x.pays),
    code_pays: x.code_pays ? x.code_pays.trim().toUpperCase().slice(0, 2) || null : null,
    code_barres: x.code_barres ? x.code_barres.replace(/\D/g, "") || null : null,
    gout: x.gout.trim() || "Classique",
    confiance: Math.min(1, Math.max(0, x.confiance)),
  };
}

// ---------------------------------------------------------------- Simulation

/**
 * Réponse factice (AI_MOCK=1) pour tester l'interface sans clé API.
 * Chaque modèle fait des « erreurs » différentes, pour voir le comparatif fonctionner.
 */
async function mockRun(model: ModelDef, barcode: string | null) {
  await new Promise((r) => setTimeout(r, 300 + model.tier * 250));
  const base: Extraction = {
    categorie: "Licence / divertissement",
    collection: "Marvel",
    serie: "Marvel Avengers 2019",
    annee_serie: 2019,
    personnage_ou_sujet: "Iron Man",
    numero_dans_serie: 3,
    total_serie: 12,
    marque: "Coca-Cola",
    gamme: "Zero Sugar",
    sans_sucre: true,
    sans_cafeine: false,
    gout: "Classique",
    pays: "France",
    code_pays: "FR",
    langues: ["français"],
    volume_ml: 330,
    format: "Standard",
    annee_estimee: 2019,
    date_peremption: null,
    code_barres: barcode ?? "5449000131805",
    texte_lu: "Coca-Cola zero sucres — Marvel Studios Avengers — 3/12",
    description: "Canette Coca-Cola Zero de la série Marvel Avengers 2019, à l'effigie d'Iron Man (n°3 sur 12).",
    champs_incertains: [],
    confiance: 0.9,
    remarques: null,
  };
  const errors: Record<number, Partial<Extraction>> = {
    1: { serie: "Avengers", numero_dans_serie: null, pays: "Belgique", code_pays: "BE", confiance: 0.55, champs_incertains: ["numero_dans_serie", "pays"] },
    2: { numero_dans_serie: 8, confiance: 0.72, champs_incertains: ["numero_dans_serie"] },
    3: { annee_estimee: 2020, confiance: 0.85 },
  };
  return {
    extraction: { ...base, ...(errors[model.tier] ?? {}) },
    inputTokens: 9000 + model.tier * 300,
    outputTokens: 700 + model.tier * 400,
  };
}
