import { z } from "zod";

/**
 * Fiche d'une canette telle que l'IA doit la remplir à partir des photos.
 * Tous les champs sont obligatoires mais "nullable" : l'IA met null quand
 * elle ne sait pas, plutôt que d'inventer.
 */

export const CATEGORIES = [
  "Standard",
  "Licence / divertissement",
  "Sport",
  "Fêtes & saisons",
  "Prénoms / personnalisé",
  "Musique",
  "Commémoratif / anniversaire",
  "Promotion / jeu concours",
  "Autre",
] as const;

export const GAMMES = [
  "Original / Classic",
  "Zero Sugar",
  "Light / Diet",
  "Life",
  "Autre",
] as const;

export const FORMATS = [
  "Standard",
  "Slim / Sleek",
  "Mini",
  "Grand format (450-500 ml)",
  "Bouteille alu",
  "Autre",
] as const;

export const ETATS = ["Neuve", "Très bon", "Bon", "Abîmée"] as const;

export const ExtractionSchema = z.object({
  categorie: z
    .enum(CATEGORIES)
    .describe("Type d'édition. 'Standard' = canette courante sans thème."),
  collection: z
    .string()
    .nullable()
    .describe(
      "Grande famille / licence / événement : 'Marvel', 'Star Wars', 'Disney', 'Coupe du Monde FIFA', 'UEFA Euro', 'Jeux Olympiques', 'Noël', 'Share a Coke'… null si Standard.",
    ),
  serie: z
    .string()
    .nullable()
    .describe(
      "Série précise dans la collection, avec l'année si connue : 'Marvel Avengers 2019', 'Coupe du Monde 2014 Brésil', 'Euro 2016 France'.",
    ),
  annee_serie: z.number().int().nullable().describe("Année de la série/campagne."),
  personnage_ou_sujet: z
    .string()
    .nullable()
    .describe(
      "Personnage, joueur, équipe, ville, prénom ou motif représenté : 'Iron Man', 'Dark Vador', 'Mickey', 'Équipe de France', 'Julie'.",
    ),
  numero_dans_serie: z
    .number()
    .int()
    .nullable()
    .describe("Numéro de la canette dans la série si imprimé (ex. '3/12' → 3)."),
  total_serie: z
    .number()
    .int()
    .nullable()
    .describe("Nombre total de canettes dans la série si imprimé (ex. '3/12' → 12)."),
  marque: z
    .string()
    .describe("Marque principale lue : 'Coca-Cola', 'Coke', 'Diet Coke', 'Coca-Cola Zero'…"),
  gamme: z.enum(GAMMES),
  sans_sucre: z.boolean().nullable(),
  sans_cafeine: z.boolean().nullable(),
  gout: z
    .string()
    .describe(
      "'Classique' si goût normal, sinon le goût : 'Cherry', 'Vanille', 'Citron', 'Lime', 'Framboise', 'Café', 'Gingembre', ou le nom d'une édition goût limité (ex. 'Creations – Starlight').",
    ),
  pays: z
    .string()
    .nullable()
    .describe("Pays de commercialisation, en français (ex. 'Japon', 'France', 'Mexique')."),
  code_pays: z
    .string()
    .nullable()
    .describe("Code ISO 3166-1 alpha-2 du pays, en majuscules (ex. 'JP', 'FR')."),
  langues: z.array(z.string()).describe("Langues des textes visibles, en français."),
  volume_ml: z.number().int().nullable().describe("Contenance en millilitres."),
  format: z.enum(FORMATS),
  annee_estimee: z
    .number()
    .int()
    .nullable()
    .describe("Année de production estimée (date de péremption, design, série)."),
  date_peremption: z
    .string()
    .nullable()
    .describe("Date de péremption / DLUO telle qu'imprimée (souvent sous la canette)."),
  code_barres: z.string().nullable().describe("Chiffres du code-barres EAN/UPC si lisibles."),
  texte_lu: z.string().describe("Transcription des principaux textes visibles (slogans, mentions)."),
  description: z
    .string()
    .describe("1 à 2 phrases en français décrivant la canette pour une vitrine de collection."),
  champs_incertains: z
    .array(z.string())
    .describe("Noms des champs ci-dessus dont tu n'es pas sûr (ex. ['annee_estimee', 'pays'])."),
  confiance: z.number().describe("Confiance globale entre 0 et 1."),
  remarques: z
    .string()
    .nullable()
    .describe("Ce que le collectionneur devrait vérifier, ou angle de photo manquant."),
});

export type Extraction = z.infer<typeof ExtractionSchema>;

/** Champs saisis par le collectionneur (non visibles sur la canette). */
export const ManualSchema = z.object({
  etat: z.enum(ETATS).nullable(),
  pleine: z.boolean().nullable(),
  quantite: z.number().int().min(1),
  emplacement: z.string().nullable(),
  date_acquisition: z.string().nullable(),
  provenance: z.string().nullable(),
  prix: z.number().nullable(),
  notes: z.string().nullable(),
});

export type Manual = z.infer<typeof ManualSchema>;

/** Fiche complète d'une canette, telle qu'elle est enregistrée. */
export const CanFieldsSchema = ExtractionSchema.omit({
  champs_incertains: true,
  confiance: true,
  remarques: true,
}).extend(ManualSchema.shape);

export type CanFields = z.infer<typeof CanFieldsSchema>;

export const EMPTY_MANUAL: Manual = {
  etat: null,
  pleine: null,
  quantite: 1,
  emplacement: null,
  date_acquisition: null,
  provenance: null,
  prix: null,
  notes: null,
};

/** Libellés pour l'interface et l'export Excel, dans l'ordre d'affichage. */
export const FIELD_LABELS: Record<keyof CanFields, string> = {
  categorie: "Catégorie",
  collection: "Collection",
  serie: "Série",
  annee_serie: "Année de la série",
  personnage_ou_sujet: "Personnage / sujet",
  numero_dans_serie: "N° dans la série",
  total_serie: "Total de la série",
  marque: "Marque",
  gamme: "Gamme",
  sans_sucre: "Sans sucre",
  sans_cafeine: "Sans caféine",
  gout: "Goût",
  pays: "Pays",
  code_pays: "Code pays",
  langues: "Langues",
  volume_ml: "Volume (ml)",
  format: "Format",
  annee_estimee: "Année estimée",
  date_peremption: "Date de péremption",
  code_barres: "Code-barres",
  texte_lu: "Textes lus",
  description: "Description",
  etat: "État",
  pleine: "Pleine",
  quantite: "Quantité",
  emplacement: "Emplacement",
  date_acquisition: "Date d'acquisition",
  provenance: "Provenance",
  prix: "Prix (€)",
  notes: "Notes",
};

export const FIELD_KEYS = Object.keys(FIELD_LABELS) as (keyof CanFields)[];

/** Titre lisible d'une canette : goût · série · personnage. */
export function canTitle(f: Partial<Pick<CanFields, "gout" | "gamme" | "serie" | "collection" | "personnage_ou_sujet">>, id?: number) {
  const t = [f.gout ?? f.gamme, f.serie ?? f.collection, f.personnage_ou_sujet].filter(Boolean).join(" · ");
  return t || (id ? `Canette n° ${id}` : "Canette");
}
