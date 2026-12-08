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
