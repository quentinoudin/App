import { getDb, Photo } from "./db";
import { BenchCase, BenchRun, Overrides, Reference } from "./benchScore";
import { Extraction } from "./schema";

export type BenchCaseFull = BenchCase & {
  created_at: string;
  photos: Photo[];
  barcode: string | null;
  note: string | null;
  runs: (BenchRun & { input_tokens: number; output_tokens: number })[];
};

type CaseRow = {
  id: number;
  created_at: string;
  photos: string;
  barcode: string | null;
  reference: string | null;
  verified: number;
  overrides: string;
  note: string | null;
};

type RunRow = {
  model_id: string;
  ok: number;
  error: string | null;
  extraction: string | null;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  duration_ms: number;
};

export function createBenchCase(photos: Photo[], barcode: string | null): number {
  const info = getDb()
    .prepare("INSERT INTO bench_cases (photos, barcode) VALUES (?, ?)")
    .run(JSON.stringify(photos), barcode);
  return Number(info.lastInsertRowid);
}

export function setBenchPhotos(id: number, photos: Photo[]) {
  getDb().prepare("UPDATE bench_cases SET photos = ? WHERE id = ?").run(JSON.stringify(photos), id);
}

export function saveRun(
  caseId: number,
  modelId: string,
  run: { ok: boolean; error: string | null; extraction: Extraction | null; input_tokens: number; output_tokens: number; cost_usd: number; duration_ms: number },
) {
  getDb()
    .prepare(
      `INSERT INTO bench_runs (case_id, model_id, ok, error, extraction, input_tokens, output_tokens, cost_usd, duration_ms)
       VALUES (@case_id, @model_id, @ok, @error, @extraction, @input_tokens, @output_tokens, @cost_usd, @duration_ms)
       ON CONFLICT (case_id, model_id) DO UPDATE SET
         ok = excluded.ok, error = excluded.error, extraction = excluded.extraction,
         input_tokens = excluded.input_tokens, output_tokens = excluded.output_tokens,
         cost_usd = excluded.cost_usd, duration_ms = excluded.duration_ms, created_at = datetime('now')`,
    )
    .run({
      case_id: caseId,
      model_id: modelId,
      ...run,
      ok: run.ok ? 1 : 0,
      extraction: run.extraction ? JSON.stringify(run.extraction) : null,
    });
}

export function updateBenchCase(
  id: number,
  patch: { reference?: Reference; overrides?: Overrides; verified?: boolean; note?: string | null },
) {
  const d = getDb();
  if (patch.reference !== undefined) d.prepare("UPDATE bench_cases SET reference = ? WHERE id = ?").run(JSON.stringify(patch.reference), id);
  if (patch.overrides !== undefined) d.prepare("UPDATE bench_cases SET overrides = ? WHERE id = ?").run(JSON.stringify(patch.overrides), id);
  if (patch.verified !== undefined) d.prepare("UPDATE bench_cases SET verified = ? WHERE id = ?").run(patch.verified ? 1 : 0, id);
  if (patch.note !== undefined) d.prepare("UPDATE bench_cases SET note = ? WHERE id = ?").run(patch.note, id);
}

export function deleteBenchCase(id: number) {
  getDb().prepare("DELETE FROM bench_cases WHERE id = ?").run(id);
}

function toCase(row: CaseRow, runs: RunRow[]): BenchCaseFull {
  return {
    id: row.id,
    created_at: row.created_at,
    photos: JSON.parse(row.photos),
    barcode: row.barcode,
    note: row.note,
    verified: Boolean(row.verified),
    reference: row.reference ? JSON.parse(row.reference) : null,
    overrides: JSON.parse(row.overrides || "{}"),
    runs: runs.map((r) => ({
      model_id: r.model_id,
      ok: Boolean(r.ok),
      error: r.error,
      extraction: r.extraction ? JSON.parse(r.extraction) : null,
      input_tokens: r.input_tokens,
      output_tokens: r.output_tokens,
      cost_usd: r.cost_usd,
      duration_ms: r.duration_ms,
    })),
  };
}

export function getBenchCase(id: number): BenchCaseFull | null {
  const d = getDb();
  const row = d.prepare("SELECT * FROM bench_cases WHERE id = ?").get(id) as CaseRow | undefined;
  if (!row) return null;
  const runs = d.prepare("SELECT * FROM bench_runs WHERE case_id = ? ORDER BY id").all(id) as RunRow[];
  return toCase(row, runs);
}

export function listBenchCases(): BenchCaseFull[] {
  const d = getDb();
  const rows = d.prepare("SELECT * FROM bench_cases ORDER BY id DESC").all() as CaseRow[];
  const runs = d.prepare("SELECT case_id, * FROM bench_runs ORDER BY id").all() as (RunRow & { case_id: number })[];
  const byCase = new Map<number, RunRow[]>();
  for (const r of runs) byCase.set(r.case_id, [...(byCase.get(r.case_id) ?? []), r]);
  return rows.map((r) => toCase(r, byCase.get(r.id) ?? []));
}
