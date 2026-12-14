import Database from "better-sqlite3";
import { beforeEach, describe, expect, it } from "vitest";
import {
  createCan, facets, findSimilar, getCan, incrementQuantity, listCans, setLabel, updateCan, useDatabase, vocabulary, deleteCan,
} from "@/lib/db";
import { can } from "./helpers";

beforeEach(() => useDatabase(new Database(":memory:")));

describe("stockage des canettes", () => {
  it("enregistre et relit une fiche complète (booléens, listes, photos)", () => {
    const id = createCan(can({ sans_cafeine: null, langues: ["français", "anglais"] }), [{ file: "a.jpg", thumb: "a_t.jpg" }], null);
    const c = getCan(id)!;
    expect(c.fields.sans_sucre).toBe(true);
    expect(c.fields.sans_cafeine).toBeNull();
    expect(c.fields.langues).toEqual(["français", "anglais"]);
    expect(c.photos).toEqual([{ file: "a.jpg", thumb: "a_t.jpg" }]);
  });

  it("met à jour, incrémente la quantité et supprime", () => {
    const id = createCan(can(), [], null);
    updateCan(id, can({ emplacement: "Boîte 4" }));
    expect(getCan(id)!.fields.emplacement).toBe("Boîte 4");
    expect(incrementQuantity(id)).toBe(2);
    deleteCan(id);
    expect(getCan(id)).toBeNull();
  });

  it("enregistre et retire l'habillage déroulé", () => {
    const id = createCan(can(), [], null);
    expect(getCan(id)!.label).toBeNull();
    setLabel(id, "cans/1/label-1.jpg");
    expect(getCan(id)!.label).toBe("cans/1/label-1.jpg");
    setLabel(id, null);
    expect(getCan(id)!.label).toBeNull();
  });

  it("ajoute la colonne de l'habillage à une base existante", () => {
    const old = new Database(":memory:");
    useDatabase(old);
    old.exec("ALTER TABLE cans DROP COLUMN label"); // base créée avant l'habillage
    useDatabase(old);
    const cols = (old.prepare("PRAGMA table_info(cans)").all() as { name: string }[]).map((c) => c.name);
    expect(cols).toContain("label");
  });

  it("filtre, recherche et compte par facette", () => {
    createCan(can(), [], null);
    createCan(can({ personnage_ou_sujet: "Thor", numero_dans_serie: 4, pays: "Japon", code_pays: "JP" }), [], null);
    createCan(can({ categorie: "Standard", collection: null, serie: null, personnage_ou_sujet: null, gout: "Cherry" }), [], null);

    expect(listCans().total).toBe(3);
    expect(listCans({ pays: "Japon" }).items.map((c) => c.personnage_ou_sujet)).toEqual(["Thor"]);
    expect(listCans({ q: "cherry" }).total).toBe(1);
    expect(facets().collection).toEqual([{ value: "Marvel", count: 2 }]);
    expect(vocabulary().gouts).toEqual(["Cherry", "Classique"]);
  });
});

describe("détection des doublons", () => {
  it("retrouve la même canette par personnage et signale un autre pays", () => {
    const id = createCan(can({ pays: "Japon", code_barres: null }), [], null);
    const res = findSimilar(can({ code_barres: null }));
    expect(res.map((r) => r.id)).toEqual([id]);
    expect(res[0].raison).toContain("même personnage");
    expect(res[0].raison).toContain("autre pays (Japon)");
  });

  it("retrouve par code-barres même sans série", () => {
    const id = createCan(can({ collection: null, serie: null, personnage_ou_sujet: null }), [], null);
    const res = findSimilar(can({ collection: null, serie: null, personnage_ou_sujet: null }));
    expect(res[0].id).toBe(id);
    expect(res[0].raison).toContain("même code-barres");
  });

  it("ne propose pas un autre personnage de la même série", () => {
    createCan(can({ personnage_ou_sujet: "Thor", code_barres: "111" }), [], null);
    expect(findSimilar(can({ code_barres: "222" }))).toEqual([]);
  });

  it("ignore la casse des libellés", () => {
    createCan(can({ personnage_ou_sujet: "iron man", code_barres: null }), [], null);
    expect(findSimilar(can({ code_barres: null }))).toHaveLength(1);
  });
});
