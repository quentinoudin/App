import ExcelJS from "exceljs";
import { CanFields, FIELD_KEYS, FIELD_LABELS } from "./schema";

type ExportRow = CanFields & { id: number; created_at: string; nb_photos: number };

function cell(v: unknown): ExcelJS.CellValue {
  if (v === null || v === undefined) return null;
  if (typeof v === "boolean") return v ? "Oui" : "Non";
  if (Array.isArray(v)) return v.join(", ");
  return v as ExcelJS.CellValue;
}

export type SeriesSummary = {
  collection: string;
  serie: string;
  canettes: number;
  exemplaires: number;
  total_serie: number | null;
  numeros: number[];
  manquants: number[];
};

/** Regroupe par série et calcule les numéros manquants quand le total est connu. */
export function summarizeSeries(rows: ExportRow[]): SeriesSummary[] {
  const map = new Map<string, SeriesSummary>();
  for (const r of rows) {
    if (!r.collection && !r.serie) continue;
    const key = `${r.collection ?? ""}\u0000${r.serie ?? ""}`;
    let s = map.get(key);
    if (!s) {
      s = {
        collection: r.collection ?? "",
        serie: r.serie ?? "",
        canettes: 0,
        exemplaires: 0,
        total_serie: null,
        numeros: [],
        manquants: [],
      };
      map.set(key, s);
    }
    s.canettes += 1;
    s.exemplaires += r.quantite ?? 1;
    if (r.total_serie) s.total_serie = Math.max(s.total_serie ?? 0, r.total_serie);
    if (r.numero_dans_serie != null && !s.numeros.includes(r.numero_dans_serie)) s.numeros.push(r.numero_dans_serie);
  }
  for (const s of map.values()) {
    s.numeros.sort((a, b) => a - b);
    if (s.total_serie) {
      for (let n = 1; n <= s.total_serie; n++) if (!s.numeros.includes(n)) s.manquants.push(n);
    }
  }
  return [...map.values()].sort((a, b) => a.collection.localeCompare(b.collection) || a.serie.localeCompare(b.serie));
}

export async function buildWorkbook(rows: ExportRow[], publicUrl?: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Canettothèque";
  wb.created = new Date();

  const ws = wb.addWorksheet("Collection", { views: [{ state: "frozen", ySplit: 1, xSplit: 1 }] });
  const columns: Partial<ExcelJS.Column>[] = [
    { header: "N°", key: "id", width: 7 },
    ...FIELD_KEYS.map((k) => ({
      header: FIELD_LABELS[k],
      key: k,
      width: ["texte_lu", "description", "notes"].includes(k) ? 50 : Math.max(12, FIELD_LABELS[k].length + 4),
    })),
    { header: "Photos", key: "nb_photos", width: 8 },
    { header: "Ajoutée le", key: "created_at", width: 18 },
  ];
  if (publicUrl) columns.push({ header: "Fiche en ligne", key: "lien", width: 40 });
  ws.columns = columns;

  for (const r of rows) {
    const values: Record<string, ExcelJS.CellValue> = { id: r.id, nb_photos: r.nb_photos, created_at: r.created_at };
    for (const k of FIELD_KEYS) values[k] = cell(r[k]);
    if (publicUrl) {
      const url = `${publicUrl.replace(/\/$/, "")}/canette/${r.id}`;
      values.lien = { text: url, hyperlink: url };
    }
    ws.addRow(values);
  }

  const header = ws.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFC8102E" } };
  header.alignment = { vertical: "middle" };
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };

  const sum = wb.addWorksheet("Séries", { views: [{ state: "frozen", ySplit: 1 }] });
  sum.columns = [
    { header: "Collection", key: "collection", width: 24 },
    { header: "Série", key: "serie", width: 34 },
    { header: "Canettes différentes", key: "canettes", width: 12 },
    { header: "Exemplaires", key: "exemplaires", width: 12 },
    { header: "Taille de la série", key: "total_serie", width: 12 },
    { header: "Numéros possédés", key: "numeros", width: 30 },
    { header: "Numéros manquants", key: "manquants", width: 30 },
  ];
  for (const s of summarizeSeries(rows)) {
    sum.addRow({
      ...s,
      numeros: s.numeros.join(", "),
      manquants: s.total_serie ? s.manquants.join(", ") || "Complète !" : "",
    });
  }
  const h2 = sum.getRow(1);
  h2.font = { bold: true, color: { argb: "FFFFFFFF" } };
  h2.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFC8102E" } };

  return Buffer.from(await wb.xlsx.writeBuffer());
}
