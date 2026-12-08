import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { Extraction, ExtractionSchema } from "./schema";

export const MODEL = process.env.CLAUDE_MODEL ?? "claude-opus-5-5";

// Relance automatique sur un modèle de secours si un filtre de sécurité refuse
// la requête. Non disponible sur les modèles Haiku.
const FALLBACK = MODEL.includes("haiku")
  ? {}
  : { betas: ["server-side-fallback-2026-07-01" as const], fallbacks: "default" as const };

const SYSTEM_PROMPT = `Tu es un expert des canettes Coca-Cola de collection (toutes marques Coca-Cola : Coke, Diet Coke, Coca-Cola Zero, Light, Life, etc.), dans le monde entier et à toutes les époques.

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

export class ExtractionError extends Error {}

function vocabularyText(v: Vocabulary, barcode: string | null): string {
  const list = (label: string, items: string[]) =>
    `${label} : ${items.length ? items.slice(0, 300).join(" | ") : "(aucun pour l'instant)"}`;
  const lines = [
    "Libellés déjà utilisés dans la collection :",
    list("Collections", v.collections),
    list("Séries", v.series),
    list("Goûts", v.gouts),
    list("Pays", v.pays),
  ];
  if (barcode) {
    lines.push(`\nCode-barres lu automatiquement par le téléphone (fiable) : ${barcode}`);
  }
  lines.push("\nRemplis la fiche de cette canette.");
  return lines.join("\n");
}

let client: Anthropic | null = null;

export async function extractFromImages(
  images: ImageInput[],
  vocab: Vocabulary,
  barcode: string | null,
): Promise<Extraction> {
  if (process.env.AI_MOCK === "1") return mockExtraction(barcode);
  if (!images.length) throw new ExtractionError("Aucune photo reçue.");

  client ??= new Anthropic();

  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    ...images.map(
      (img): Anthropic.Beta.BetaImageBlockParam => ({
        type: "image",
        source: { type: "base64", media_type: img.mediaType, data: img.base64 },
      }),
    ),
    { type: "text", text: vocabularyText(vocab, barcode) },
  ];

  let response;
  try {
    response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      ...FALLBACK,
      system: SYSTEM_PROMPT,
      output_config: { effort: "medium", format: betaZodOutputFormat(ExtractionSchema) },
      messages: [{ role: "user", content }],
    });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      throw new ExtractionError("Clé API Anthropic invalide ou manquante (ANTHROPIC_API_KEY).");
    }
    if (error instanceof Anthropic.RateLimitError) {
      throw new ExtractionError("Trop de demandes d'un coup, réessaie dans une minute.");
    }
    if (error instanceof Anthropic.APIError) {
      throw new ExtractionError(`Erreur de l'IA (${error.status ?? "réseau"}) : ${error.message}`);
    }
    throw error;
  }

  if (response.stop_reason === "refusal") {
    throw new ExtractionError("L'IA a refusé d'analyser ces photos. Remplis la fiche à la main.");
  }
  if (response.stop_reason === "max_tokens" || !response.parsed_output) {
    throw new ExtractionError("Réponse de l'IA incomplète, réessaie.");
  }
  return cleanExtraction(response.parsed_output);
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

/** Réponse factice pour tester l'interface sans clé API (AI_MOCK=1). */
function mockExtraction(barcode: string | null): Extraction {
  return {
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
    champs_incertains: ["annee_estimee", "date_peremption"],
    confiance: 0.82,
    remarques: "Prends aussi une photo du dessous pour lire la date de péremption.",
  };
}
