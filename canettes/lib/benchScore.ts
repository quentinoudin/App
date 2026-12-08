/**
 * Notation du comparatif de modèles : fonctions pures, sans base de données,
 * pour être testées facilement.
 */
import { Extraction } from "./schema";

export const SCORED_FIELDS = [
  "categorie",
  "collection",
  "serie",
  "annee_serie",
  "personnage_ou_sujet",
  "numero_dans_serie",
  "total_serie",
  "marque",
  "gamme",
  "sans_sucre",
  "sans_cafeine",
  "gout",
  "pays",
  "code_pays",
  "langues",
  "volume_ml",
  "format",
  "annee_estimee",
  "date_peremption",
  "code_barres",
] as const satisfies readonly (keyof Extraction)[];

export type ScoredField = (typeof SCORED_FIELDS)[number];

/** Les champs qui comptent le plus pour le collectionneur. */
export const KEY_FIELDS: ScoredField[] = [
  "collection",
  "serie",
  "personnage_ou_sujet",
  "numero_dans_serie",
  "pays",
  "gout",
  "gamme",
  "sans_sucre",
  "volume_ml",
];

export type Reference = Partial<Record<ScoredField, unknown>>;
/** Corrections manuelles : modelId → champ → juste (true) / faux (false). */
export type Overrides = Record<string, Partial<Record<ScoredField, boolean>>>;

export type BenchRun = {
  model_id: string;
  ok: boolean;
  error: string | null;
  extraction: Extraction | null;
  cost_usd: number;
  duration_ms: number;
};

export type BenchCase = {
  id: number;
  verified: boolean;
  reference: Reference | null;
  overrides: Overrides;
  runs: BenchRun[];
};

/** Seuil de confiance sous lequel on passe au modèle expert. */
export const ESCALATION_CONFIDENCE = 0.7;

export function shouldEscalate(x: Extraction | null): boolean {
  if (!x) return true;
  if (x.confiance < ESCALATION_CONFIDENCE) return true;
  return x.champs_incertains.some((f) => (KEY_FIELDS as string[]).includes(f));
}

export function normalize(v: unknown): string | number | boolean | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "number" || typeof v === "boolean") return v;
  if (Array.isArray(v)) {
    const items = v.map((x) => normalize(x)).filter((x) => x !== null).map(String).sort();
    return items.length ? items.join("|") : null;
  }
  const s = String(v)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’'`]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  return s === "" ? null : s;
}

export function sameValue(a: unknown, b: unknown): boolean {
  return normalize(a) === normalize(b);
}

/** Le champ est-il juste pour ce modèle ? (correction manuelle prioritaire) */
export function isCorrect(c: BenchCase, run: BenchRun, field: ScoredField): boolean {
  const forced = c.overrides[run.model_id]?.[field];
  if (forced !== undefined) return forced;
  if (!run.ok || !run.extraction || !c.reference) return false;
  return sameValue(run.extraction[field], c.reference[field]);
}

/**
 * Propose une référence : pour chaque champ, la valeur donnée par le plus de
 * modèles ; en cas d'égalité, celle du modèle le plus fort.
 */
export function majorityReference(runs: BenchRun[], tierOf: (modelId: string) => number): Reference {
  const ok = runs.filter((r) => r.ok && r.extraction);
  const ref: Reference = {};
  for (const f of SCORED_FIELDS) {
    const votes = new Map<string, { value: unknown; count: number; tier: number }>();
    for (const r of ok) {
      const value = r.extraction![f];
      const key = JSON.stringify(normalize(value));
      const v = votes.get(key) ?? { value, count: 0, tier: 0 };
      v.count += 1;
      v.tier = Math.max(v.tier, tierOf(r.model_id));
      votes.set(key, v);
    }
    const best = [...votes.values()].sort((a, b) => b.count - a.count || b.tier - a.tier)[0];
    ref[f] = best ? best.value : null;
  }
  return ref;
}

export type ModelStats = {
  model_id: string;
  cases: number;
  failures: number;
  keyAccuracy: number;
  allAccuracy: number;
  avgCost: number;
  avgDurationMs: number;
  escalationRate: number;
  fieldAccuracy: Record<ScoredField, number>;
};

function accuracy(c: BenchCase, run: BenchRun, fields: readonly ScoredField[]) {
  return fields.filter((f) => isCorrect(c, run, f)).length / fields.length;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export function modelStats(cases: BenchCase[], modelIds: string[]): ModelStats[] {
  const verified = cases.filter((c) => c.verified && c.reference);
  return modelIds
    .map((model_id) => {
      const pairs = verified.flatMap((c) => {
        const run = c.runs.find((r) => r.model_id === model_id);
        return run ? [{ c, run }] : [];
      });
      const fieldAccuracy = Object.fromEntries(
        SCORED_FIELDS.map((f) => [f, avg(pairs.map(({ c, run }) => (isCorrect(c, run, f) ? 1 : 0)))]),
      ) as Record<ScoredField, number>;
      return {
        model_id,
        cases: pairs.length,
        failures: pairs.filter(({ run }) => !run.ok).length,
        keyAccuracy: avg(pairs.map(({ c, run }) => accuracy(c, run, KEY_FIELDS))),
        allAccuracy: avg(pairs.map(({ c, run }) => accuracy(c, run, SCORED_FIELDS))),
        avgCost: avg(pairs.map(({ run }) => run.cost_usd)),
        avgDurationMs: avg(pairs.map(({ run }) => run.duration_ms)),
        escalationRate: avg(pairs.map(({ run }) => (shouldEscalate(run.ok ? run.extraction : null) ? 1 : 0))),
        fieldAccuracy,
      };
    })
    .filter((s) => s.cases > 0);
}

export type CascadeStats = {
  base: string;
  expert: string;
  cases: number;
  keyAccuracy: number;
  allAccuracy: number;
  escalationRate: number;
  avgCost: number;
};

/**
 * Simule « modèle de base, puis expert si besoin » sur les tests vérifiés
 * où les deux modèles ont tourné.
 */
export function cascadeStats(cases: BenchCase[], modelIds: string[]): CascadeStats[] {
  const verified = cases.filter((c) => c.verified && c.reference);
  const out: CascadeStats[] = [];
  for (const base of modelIds) {
    for (const expert of modelIds) {
      if (base === expert) continue;
      const rows = verified.flatMap((c) => {
        const b = c.runs.find((r) => r.model_id === base);
        const e = c.runs.find((r) => r.model_id === expert);
        if (!b || !e) return [];
        const escalate = shouldEscalate(b.ok ? b.extraction : null);
        const used = escalate ? e : b;
        return [
          {
            key: accuracy(c, used, KEY_FIELDS),
            all: accuracy(c, used, SCORED_FIELDS),
            escalate,
            cost: b.cost_usd + (escalate ? e.cost_usd : 0),
          },
        ];
      });
      if (!rows.length) continue;
      out.push({
        base,
        expert,
        cases: rows.length,
        keyAccuracy: avg(rows.map((r) => r.key)),
        allAccuracy: avg(rows.map((r) => r.all)),
        escalationRate: avg(rows.map((r) => (r.escalate ? 1 : 0))),
        avgCost: avg(rows.map((r) => r.cost)),
      });
    }
  }
  return out.sort((a, b) => b.keyAccuracy - a.keyAccuracy || a.avgCost - b.avgCost);
}
