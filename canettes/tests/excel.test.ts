import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildWorkbook, summarizeSeries } from "@/lib/excel";
import { can } from "./helpers";

const row = (id: number, over = {}) => ({ id, created_at: "2026-12-08", nb_photos: 4, ...can(over) });

describe("export Excel", () => {
  it("calcule les numéros manquants d'une série", () => {
    const s = summarizeSeries([row(1, { numero_dans_serie: 1 }), row(2, { numero_dans_serie: 3, quantite: 2 })]);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ canettes: 2, exemplaires: 3, total_serie: 12, numeros: [1, 3] });
    expect(s[0].manquants).toEqual([2, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it("produit un classeur lisible avec en-têtes en français", async () => {
    const buf = await buildWorkbook([row(1)], "https://exemple.fr");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("Collection")!;
    const headers = (ws.getRow(1).values as unknown[]).slice(1);
    expect(headers).toContain("Personnage / sujet");
    expect(headers).toContain("Sans sucre");
    const values = (ws.getRow(2).values as unknown[]).slice(1);
    expect(values).toContain("Iron Man");
    expect(values).toContain("Oui");
    expect(wb.getWorksheet("Séries")!.rowCount).toBe(2);
  });
});
