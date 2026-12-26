import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { CanFields, CanFieldsSchema, Extraction, FIELD_KEYS } from "./schema";

import { DATA_DIR } from "./paths";

export { DATA_DIR };

const BOOL_FIELDS = new Set<keyof CanFields>(["sans_sucre", "sans_cafeine", "pleine"]);
const JSON_FIELDS = new Set<keyof CanFields>(["langues"]);

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  db = new Database(path.join(DATA_DIR, "collection.db"));
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  return db;
}

/** Pour les tests : base en mémoire. */
export function useDatabase(instance: Database.Database) {
  migrate(instance);
  instance.pragma("foreign_keys = ON");
  db = instance;
}

function migrate(d: Database.Database) {
  const cols = FIELD_KEYS.map((k) => `${k} ${columnType(k)}`).join(",\n      ");
  d.exec(`
    CREATE TABLE IF NOT EXISTS cans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      ai_json TEXT,
      ai_confiance REAL,
      ${cols}
    );
    CREATE TABLE IF NOT EXISTS photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      can_id INTEGER NOT NULL REFERENCES cans(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      file TEXT NOT NULL,
      thumb TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_photos_can ON photos(can_id, position);
    CREATE INDEX IF NOT EXISTS idx_cans_collection ON cans(collection, serie);
    CREATE INDEX IF NOT EXISTS idx_cans_barcode ON cans(code_barres);

    -- Comparatif de modèles d'IA
    CREATE TABLE IF NOT EXISTS bench_cases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      photos TEXT NOT NULL,
      barcode TEXT,
      reference TEXT,
      verified INTEGER NOT NULL DEFAULT 0,
      overrides TEXT NOT NULL DEFAULT '{}',
      note TEXT
    );
    CREATE TABLE IF NOT EXISTS bench_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      case_id INTEGER NOT NULL REFERENCES bench_cases(id) ON DELETE CASCADE,
      model_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      ok INTEGER NOT NULL,
      error TEXT,
      extraction TEXT,
      input_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0,
      cost_usd REAL NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      UNIQUE (case_id, model_id)
    );
  `);
  // Habillage déroulé (ajouté après coup : colonnes créées si absentes)
  const existing = new Set((d.prepare("PRAGMA table_info(cans)").all() as { name: string }[]).map((c) => c.name));
  for (const [name, type] of [
    ["label_status", "TEXT"], ["label_progress", "REAL"], ["label_step", "TEXT"], ["label_error", "TEXT"],
    ["label_file", "TEXT"], ["label_width", "INTEGER"], ["label_height", "INTEGER"],
  ] as const) {
    if (!existing.has(name)) d.exec(`ALTER TABLE cans ADD COLUMN ${name} ${type}`);
  }
  // un traitement interrompu (serveur arrêté) ne reprendra pas tout seul
  d.prepare(
    "UPDATE cans SET label_status = CASE WHEN label_file IS NOT NULL THEN 'done' ELSE 'error' END, label_error = 'Traitement interrompu (serveur redémarré) : relancez-le.' WHERE label_status IN ('queued', 'processing')",
  ).run();
}

export type LabelState = {
  status: "none" | "queued" | "processing" | "review" | "done" | "error";
  progress: number;
  step: string | null;
  error: string | null;
  file: string | null;
  width: number | null;
  height: number | null;
};

export function getLabel(id: number): LabelState {
  const r = getDb()
    .prepare("SELECT label_status, label_progress, label_step, label_error, label_file, label_width, label_height FROM cans WHERE id = ?")
    .get(id) as Record<string, unknown> | undefined;
  return {
    status: ((r?.label_status as string) || "none") as LabelState["status"],
    progress: Number(r?.label_progress ?? 0),
    step: (r?.label_step as string) ?? null,
    error: (r?.label_error as string) ?? null,
    file: (r?.label_file as string) ?? null,
    width: (r?.label_width as number) ?? null,
    height: (r?.label_height as number) ?? null,
  };
}

const LABEL_COLS = { status: "label_status", progress: "label_progress", step: "label_step", error: "label_error", file: "label_file", width: "label_width", height: "label_height" } as const;

export function setLabel(id: number, patch: Partial<LabelState>) {
  const keys = Object.keys(patch) as (keyof LabelState)[];
  if (!keys.length) return;
  getDb()
    .prepare(`UPDATE cans SET ${keys.map((k) => `${LABEL_COLS[k]} = @${k}`).join(", ")} WHERE id = @id`)
    .run({ ...patch, id });
}

function columnType(k: keyof CanFields): string {
  if (BOOL_FIELDS.has(k)) return "INTEGER";
  if (["annee_serie", "numero_dans_serie", "total_serie", "volume_ml", "annee_estimee", "quantite"].includes(k))
    return "INTEGER";
  if (k === "prix") return "REAL";
  return "TEXT";
}

function toRow(fields: CanFields): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  for (const k of FIELD_KEYS) {
    const v = fields[k];
    if (JSON_FIELDS.has(k)) row[k] = JSON.stringify(v ?? []);
    else if (BOOL_FIELDS.has(k)) row[k] = v === null || v === undefined ? null : v ? 1 : 0;
    else row[k] = v ?? null;
  }
  return row;
}

function fromRow(row: Record<string, unknown>): CanFields {
  const out: Record<string, unknown> = {};
  for (const k of FIELD_KEYS) {
    const v = row[k];
    if (JSON_FIELDS.has(k)) out[k] = v ? JSON.parse(String(v)) : [];
    else if (BOOL_FIELDS.has(k)) out[k] = v === null || v === undefined ? null : Boolean(v);
    else out[k] = v ?? null;
  }
  return out as CanFields;
}

export type Photo = { file: string; thumb: string };

export type CanRecord = {
  id: number;
  created_at: string;
  updated_at: string;
  fields: CanFields;
  photos: Photo[];
  ai: Extraction | null;
  label: LabelState;
};

export type CanSummary = {
  id: number;
  thumb: string | null;
  collection: string | null;
  serie: string | null;
  personnage_ou_sujet: string | null;
  numero_dans_serie: number | null;
  total_serie: number | null;
  pays: string | null;
  code_pays: string | null;
  gout: string;
  gamme: string;
  volume_ml: number | null;
  quantite: number;
};

export function createCan(fields: CanFields, photos: Photo[], ai: Extraction | null): number {
  const d = getDb();
  const parsed = CanFieldsSchema.parse(fields);
  const row = toRow(parsed);
  const keys = Object.keys(row);
  const tx = d.transaction(() => {
    const info = d
      .prepare(
        `INSERT INTO cans (${keys.join(", ")}, ai_json, ai_confiance)
         VALUES (${keys.map((k) => "@" + k).join(", ")}, @ai_json, @ai_confiance)`,
      )
      .run({ ...row, ai_json: ai ? JSON.stringify(ai) : null, ai_confiance: ai?.confiance ?? null });
    const id = Number(info.lastInsertRowid);
    const ins = d.prepare("INSERT INTO photos (can_id, position, file, thumb) VALUES (?, ?, ?, ?)");
    photos.forEach((p, i) => ins.run(id, i, p.file, p.thumb));
    return id;
  });
  return tx();
}

export function updateCan(id: number, fields: CanFields) {
  const parsed = CanFieldsSchema.parse(fields);
  const row = toRow(parsed);
  const sets = Object.keys(row).map((k) => `${k} = @${k}`).join(", ");
  getDb()
    .prepare(`UPDATE cans SET ${sets}, updated_at = datetime('now') WHERE id = @id`)
    .run({ ...row, id });
}

export function setPhotos(id: number, photos: Photo[]) {
  const d = getDb();
  d.transaction(() => {
    d.prepare("DELETE FROM photos WHERE can_id = ?").run(id);
    const ins = d.prepare("INSERT INTO photos (can_id, position, file, thumb) VALUES (?, ?, ?, ?)");
    photos.forEach((p, i) => ins.run(id, i, p.file, p.thumb));
  })();
}

export function incrementQuantity(id: number): number {
  const d = getDb();
  d.prepare("UPDATE cans SET quantite = quantite + 1, updated_at = datetime('now') WHERE id = ?").run(id);
  const r = d.prepare("SELECT quantite FROM cans WHERE id = ?").get(id) as { quantite: number } | undefined;
  return r?.quantite ?? 0;
}

export function deleteCan(id: number): Photo[] {
  const d = getDb();
  const photos = d.prepare("SELECT file, thumb FROM photos WHERE can_id = ?").all(id) as Photo[];
  d.prepare("DELETE FROM cans WHERE id = ?").run(id);
  return photos;
}

export function getCan(id: number): CanRecord | null {
  const d = getDb();
  const row = d.prepare("SELECT * FROM cans WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  if (!row) return null;
  const photos = d
    .prepare("SELECT file, thumb FROM photos WHERE can_id = ? ORDER BY position")
    .all(id) as Photo[];
  return {
    id: Number(row.id),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    fields: fromRow(row),
    photos,
    ai: row.ai_json ? JSON.parse(String(row.ai_json)) : null,
    label: getLabel(id),
  };
}

export const FILTER_KEYS = ["categorie", "collection", "serie", "pays", "gout", "gamme", "format"] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];
export type Filters = Partial<Record<FilterKey, string>> & { q?: string };

function whereClause(filters: Filters): { sql: string; params: Record<string, string> } {
  const parts: string[] = [];
  const params: Record<string, string> = {};
  for (const k of FILTER_KEYS) {
    const v = filters[k];
    if (v) {
      parts.push(`${k} = @${k}`);
      params[k] = v;
    }
  }
  if (filters.q?.trim()) {
    const searchable = [
      "collection", "serie", "personnage_ou_sujet", "pays", "gout", "marque",
      "texte_lu", "description", "code_barres", "emplacement", "notes",
    ];
    parts.push("(" + searchable.map((c) => `${c} LIKE @q`).join(" OR ") + ")");
    params.q = `%${filters.q.trim()}%`;
  }
  return { sql: parts.length ? "WHERE " + parts.join(" AND ") : "", params };
}

export function listCans(filters: Filters = {}, limit = 500, offset = 0): { items: CanSummary[]; total: number } {
  const d = getDb();
  const { sql, params } = whereClause(filters);
  const total = (d.prepare(`SELECT COUNT(*) AS n FROM cans ${sql}`).get(params) as { n: number }).n;
  const items = d
    .prepare(
      `SELECT c.id, c.collection, c.serie, c.personnage_ou_sujet, c.numero_dans_serie, c.total_serie,
              c.pays, c.code_pays, c.gout, c.gamme, c.volume_ml, c.quantite,
              (SELECT thumb FROM photos p WHERE p.can_id = c.id ORDER BY position LIMIT 1) AS thumb
       FROM cans c ${sql}
       ORDER BY c.collection IS NULL, c.collection, c.serie, c.numero_dans_serie, c.id DESC
       LIMIT @limit OFFSET @offset`,
    )
    .all({ ...params, limit, offset }) as CanSummary[];
  return { items, total };
}

/** Valeurs distinctes (avec compte) pour les filtres de la galerie. */
export function facets(): Record<FilterKey, { value: string; count: number }[]> {
  const d = getDb();
  const out = {} as Record<FilterKey, { value: string; count: number }[]>;
  for (const k of FILTER_KEYS) {
    out[k] = d
      .prepare(
        `SELECT ${k} AS value, COUNT(*) AS count FROM cans WHERE ${k} IS NOT NULL AND ${k} != ''
         GROUP BY ${k} ORDER BY count DESC, value`,
      )
      .all() as { value: string; count: number }[];
  }
  return out;
}

/**
 * Vocabulaire déjà utilisé dans la collection, transmis à l'IA pour qu'elle
 * réutilise exactement les mêmes libellés (sinon on se retrouve avec
 * "Marvel", "Marvel Avengers" et "MARVEL" pour la même chose).
 */
export function vocabulary(): { collections: string[]; series: string[]; gouts: string[]; pays: string[] } {
  const d = getDb();
  const col = (sql: string) => (d.prepare(sql).all() as { v: string }[]).map((r) => r.v);
  return {
    collections: col("SELECT DISTINCT collection AS v FROM cans WHERE collection IS NOT NULL ORDER BY v"),
    series: col("SELECT DISTINCT serie AS v FROM cans WHERE serie IS NOT NULL ORDER BY v"),
    gouts: col("SELECT DISTINCT gout AS v FROM cans WHERE gout IS NOT NULL ORDER BY v"),
    pays: col("SELECT DISTINCT pays AS v FROM cans WHERE pays IS NOT NULL ORDER BY v"),
  };
}

export type SimilarCan = CanSummary & { raison: string };

const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

/**
 * Cherche dans la collection des canettes qui pourraient être la même
 * que celle qu'on vient d'analyser : même code-barres, ou même
 * série + personnage (+ pays).
 */
export function findSimilar(x: Pick<CanFields, "code_barres" | "collection" | "serie" | "personnage_ou_sujet" | "pays" | "gout" | "volume_ml" | "numero_dans_serie">): SimilarCan[] {
  const d = getDb();
  const rows = d
    .prepare(
      `SELECT c.id, c.collection, c.serie, c.personnage_ou_sujet, c.numero_dans_serie, c.total_serie,
              c.pays, c.code_pays, c.gout, c.gamme, c.volume_ml, c.quantite, c.code_barres,
              (SELECT thumb FROM photos p WHERE p.can_id = c.id ORDER BY position LIMIT 1) AS thumb
       FROM cans c
       WHERE (@barcode IS NOT NULL AND c.code_barres = @barcode)
          OR (@serie IS NOT NULL AND LOWER(c.serie) = @serie)
          OR (@collection IS NOT NULL AND @perso IS NOT NULL AND LOWER(c.collection) = @collection
              AND LOWER(c.personnage_ou_sujet) = @perso)
       LIMIT 50`,
    )
    .all({
      barcode: x.code_barres || null,
      serie: norm(x.serie) || null,
      collection: norm(x.collection) || null,
      perso: norm(x.personnage_ou_sujet) || null,
    }) as (CanSummary & { code_barres: string | null })[];

  const scored = rows
    .map((r) => {
      let score = 0;
      let fort = false; // indice fort : même code-barres ou même personnage
      const raisons: string[] = [];
      if (x.code_barres && r.code_barres === x.code_barres) {
        score += 3;
        fort = true;
        raisons.push("même code-barres");
      }
      if (norm(x.serie) && norm(r.serie) === norm(x.serie)) score += 1;
      if (norm(x.personnage_ou_sujet) && norm(r.personnage_ou_sujet) === norm(x.personnage_ou_sujet)) {
        score += 2;
        fort = true;
        raisons.push("même personnage");
      } else if (!norm(x.personnage_ou_sujet) && !norm(r.personnage_ou_sujet) && norm(x.serie) && norm(r.serie) === norm(x.serie)) {
        fort = true; // série sans personnage (ex. canette de Noël unique)
      }
      if (x.numero_dans_serie != null && r.numero_dans_serie === x.numero_dans_serie) {
        score += 1;
        raisons.push("même numéro");
      }
      const memePays = norm(x.pays) && norm(r.pays) === norm(x.pays);
      if (memePays) score += 1;
      else if (x.pays && r.pays) raisons.push(`autre pays (${r.pays})`);
      if (norm(x.gout) && norm(r.gout) !== norm(x.gout)) raisons.push(`autre goût (${r.gout})`);
      if (x.volume_ml && r.volume_ml && r.volume_ml !== x.volume_ml) raisons.push(`autre taille (${r.volume_ml} ml)`);
      if (!raisons.length) raisons.push("même série");
      return { score, fort, r, raison: raisons.join(", ") };
    })
    .filter((s) => s.fort)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);

  return scored.map(({ r, raison }) => {
    const { code_barres: _ignored, ...rest } = r;
    return { ...rest, raison };
  });
}

export function allCansForExport(): (CanFields & { id: number; created_at: string; nb_photos: number })[] {
  const d = getDb();
  const rows = d
    .prepare(
      `SELECT c.*, (SELECT COUNT(*) FROM photos p WHERE p.can_id = c.id) AS nb_photos
       FROM cans c ORDER BY c.collection IS NULL, c.collection, c.serie, c.numero_dans_serie, c.id`,
    )
    .all() as Record<string, unknown>[];
  return rows.map((r) => ({
    id: Number(r.id),
    created_at: String(r.created_at),
    nb_photos: Number(r.nb_photos),
    ...fromRow(r),
  }));
}
