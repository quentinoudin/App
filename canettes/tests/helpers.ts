import { CanFields, EMPTY_MANUAL } from "@/lib/schema";

export function can(over: Partial<CanFields> = {}): CanFields {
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
    code_barres: "5449000131805",
    texte_lu: "",
    description: "",
    ...EMPTY_MANUAL,
    ...over,
  };
}
