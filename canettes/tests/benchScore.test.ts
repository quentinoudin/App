import { describe, expect, it } from "vitest";
import {
  BenchCase, BenchRun, KEY_FIELDS, cascadeStats, isCorrect, majorityReference, modelStats, normalize, shouldEscalate,
} from "@/lib/benchScore";
import { Extraction } from "@/lib/schema";
import { can } from "./helpers";

function extraction(over: Partial<Extraction> = {}): Extraction {
  const { quantite: _q, etat: _e, pleine: _p, emplacement: _l, date_acquisition: _d, provenance: _pr, prix: _x, notes: _n, ...base } = can();
  return { ...base, champs_incertains: [], confiance: 0.9, remarques: null, ...over };
}
const run = (model_id: string, over: Partial<Extraction> = {}, cost = 0.01): BenchRun => ({
  model_id, ok: true, error: null, extraction: extraction(over), cost_usd: cost, duration_ms: 1000,
});
const failed = (model_id: string): BenchRun => ({ model_id, ok: false, error: "x", extraction: null, cost_usd: 0, duration_ms: 10 });

const reference = () => {
  const { champs_incertains: _c, confiance: _f, remarques: _r, texte_lu: _t, description: _d, ...ref } = extraction();
  return ref;
};

describe("comparaison des valeurs", () => {
  it("ignore accents, majuscules et espaces ; compare les listes sans ordre", () => {
    expect(normalize("  Équipe de  France ")).toBe(normalize("equipe de france"));
    expect(normalize(["anglais", "Français"])).toBe(normalize(["francais", "anglais"]));
    expect(normalize("")).toBeNull();
  });

  it("applique les corrections manuelles en priorité", () => {
    const c: BenchCase = { id: 1, verified: true, reference: reference(), overrides: { a: { serie: true } }, runs: [] };
    const r = run("a", { serie: "Avengers 2019" });
    expect(isCorrect(c, r, "serie")).toBe(true);
    expect(isCorrect({ ...c, overrides: {} }, r, "serie")).toBe(false);
  });
});

describe("passage à l'expert", () => {
  it("se déclenche sur confiance faible, doute sur un champ clé ou échec", () => {
    expect(shouldEscalate(extraction())).toBe(false);
    expect(shouldEscalate(extraction({ confiance: 0.5 }))).toBe(true);
    expect(shouldEscalate(extraction({ champs_incertains: ["numero_dans_serie"] }))).toBe(true);
    expect(shouldEscalate(extraction({ champs_incertains: ["date_peremption"] }))).toBe(false);
    expect(shouldEscalate(null)).toBe(true);
  });
});

describe("référence par vote", () => {
  it("prend la majorité, et le modèle le plus fort en cas d'égalité", () => {
    const ref = majorityReference(
      [run("faible", { pays: "Belgique" }), run("fort", { pays: "France" }), run("moyen", { pays: "France", numero_dans_serie: 8 }), failed("ko")],
      (id) => ({ faible: 1, moyen: 2, fort: 5 })[id] ?? 0,
    );
    expect(ref.pays).toBe("France");
    expect(ref.numero_dans_serie).toBe(3); // 2 votes contre 1
  });
});

describe("statistiques", () => {
  const cases: BenchCase[] = [
    // le modèle de base se trompe et doute → l'expert corrige
    { id: 1, verified: true, reference: reference(), overrides: {}, runs: [
      run("base", { numero_dans_serie: 8, champs_incertains: ["numero_dans_serie"] }, 0.001),
      run("expert", {}, 0.05),
    ] },
    // le modèle de base a juste et est sûr de lui → pas d'expert
    { id: 2, verified: true, reference: reference(), overrides: {}, runs: [run("base", {}, 0.001), run("expert", {}, 0.05)] },
    // non vérifié : ignoré
    { id: 3, verified: false, reference: reference(), overrides: {}, runs: [failed("base"), failed("expert")] },
  ];

  it("calcule exactitude et coût par modèle", () => {
    const [base] = modelStats(cases, ["base"]);
    expect(base.cases).toBe(2);
    expect(base.keyAccuracy).toBeCloseTo((KEY_FIELDS.length - 1 + KEY_FIELDS.length) / (2 * KEY_FIELDS.length));
    expect(base.avgCost).toBeCloseTo(0.001);
    expect(base.escalationRate).toBe(0.5);
  });

  it("simule base → expert", () => {
    const c = cascadeStats(cases, ["base", "expert"]).find((x) => x.base === "base")!;
    expect(c.keyAccuracy).toBe(1);
    expect(c.escalationRate).toBe(0.5);
    expect(c.avgCost).toBeCloseTo((0.001 + 0.05 + 0.001) / 2);
  });
});
