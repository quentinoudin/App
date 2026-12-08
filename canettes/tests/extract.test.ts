import { describe, expect, it } from "vitest";
import { cleanExtraction } from "@/lib/extract";
import { Extraction } from "@/lib/schema";
import { can } from "./helpers";

describe("nettoyage de la réponse de l'IA", () => {
  it("normalise code pays, code-barres, confiance et libellés vides", () => {
    const { quantite: _q, etat: _e, pleine: _p, emplacement: _l, date_acquisition: _d, provenance: _pr, prix: _x, notes: _n, ...base } = can();
    const x: Extraction = {
      ...base,
      collection: "  ",
      code_pays: "fr ",
      code_barres: "5 449000-131805",
      gout: " ",
      champs_incertains: [],
      confiance: 1.4,
      remarques: null,
    };
    const c = cleanExtraction(x);
    expect(c.collection).toBeNull();
    expect(c.code_pays).toBe("FR");
    expect(c.code_barres).toBe("5449000131805");
    expect(c.gout).toBe("Classique");
    expect(c.confiance).toBe(1);
  });
});

import { parseJson } from "@/lib/extract";

describe("lecture du JSON des autres modèles", () => {
  it("accepte un JSON entouré de ``` et refuse une fiche incomplète", () => {
    const { quantite: _q, etat: _e, pleine: _p, emplacement: _l, date_acquisition: _d, provenance: _pr, prix: _x, notes: _n, ...base } = can();
    const full = { ...base, champs_incertains: [], confiance: 0.8, remarques: null };
    expect(parseJson("```json\n" + JSON.stringify(full) + "\n```").pays).toBe("France");
    expect(() => parseJson(JSON.stringify({ ...full, gamme: "Inconnue" }))).toThrow(/gamme/);
    expect(() => parseJson("pas du json")).toThrow(/JSON/);
  });
});
