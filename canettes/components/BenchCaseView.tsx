"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  BenchRun,
  KEY_FIELDS,
  Overrides,
  Reference,
  SCORED_FIELDS,
  ScoredField,
  isCorrect,
  majorityReference,
  shouldEscalate,
} from "@/lib/benchScore";
import { COLLECTION_SIZE, display, seconds, usd } from "@/lib/format";
import { CATEGORIES, FIELD_LABELS, FORMATS, GAMMES } from "@/lib/schema";
import type { ModelInfo } from "./BenchNew";

type Run = BenchRun & { input_tokens: number; output_tokens: number };
export type CaseData = {
  id: number;
  created_at: string;
  photos: { file: string; thumb: string }[];
  verified: boolean;
  reference: Reference | null;
  overrides: Overrides;
  note: string | null;
  runs: Run[];
};

const ENUMS: Partial<Record<ScoredField, readonly string[]>> = {
  categorie: CATEGORIES,
  gamme: GAMMES,
  format: FORMATS,
};
const BOOLS: ScoredField[] = ["sans_sucre", "sans_cafeine"];
const INTS: ScoredField[] = ["annee_serie", "numero_dans_serie", "total_serie", "volume_ml", "annee_estimee"];

export function BenchCaseView({ initial, models }: { initial: CaseData; models: ModelInfo[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const [c, setC] = useState(initial);
  const [running, setRunning] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const caseRef = useRef(c);
  caseRef.current = c;

  const label = (id: string) => models.find((m) => m.id === id)?.label ?? id;
  const tierOf = useCallback((id: string) => models.find((m) => m.id === id)?.tier ?? 0, [models]);

  const patch = useCallback(
    async (body: { reference?: Reference; overrides?: Overrides; verified?: boolean; note?: string | null }) => {
      setC((prev) => ({ ...prev, ...body }));
      const res = await fetch(`/api/bench/cases/${initial.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) setError("Enregistrement impossible");
    },
    [initial.id],
  );

  const run = useCallback(
    async (ids: string[]) => {
      setError(null);
      setRunning((r) => [...new Set([...r, ...ids])]);
      await Promise.all(
        ids.map(async (id) => {
          try {
            const res = await fetch(`/api/bench/cases/${initial.id}/run`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ model: id }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            const fresh = (data.runs as Run[]).find((r) => r.model_id === id);
            if (fresh) setC((prev) => ({ ...prev, runs: [...prev.runs.filter((r) => r.model_id !== id), fresh] }));
          } catch (e) {
            setError(`${label(id)} : ${e instanceof Error ? e.message : "erreur"}`);
          } finally {
            setRunning((r) => r.filter((x) => x !== id));
          }
        }),
      );
      // Première fois : on propose une référence par vote majoritaire.
      const cur = caseRef.current;
      if (!cur.reference && cur.runs.some((r) => r.ok)) {
        await patch({ reference: majorityReference(cur.runs, tierOf) });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [initial.id, patch, tierOf],
  );

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const ids = (params.get("run") ?? "").split(",").filter(Boolean);
    if (ids.length) {
      router.replace(`/tester/${initial.id}`, { scroll: false });
      run(ids);
    }
  }, [params, router, run, initial.id]);

  // Enregistrement différé de la référence pendant la saisie.
  const refTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function setRefField(f: ScoredField, v: unknown) {
    const reference = { ...(c.reference ?? {}), [f]: v };
    setC((prev) => ({ ...prev, reference }));
    if (refTimer.current) clearTimeout(refTimer.current);
    refTimer.current = setTimeout(() => patch({ reference }), 600);
  }

  function cycleOverride(modelId: string, f: ScoredField) {
    const cur = c.overrides[modelId]?.[f];
    const next = cur === undefined ? true : cur === true ? false : undefined;
    const forModel = { ...(c.overrides[modelId] ?? {}) };
    if (next === undefined) delete forModel[f];
    else forModel[f] = next;
    patch({ overrides: { ...c.overrides, [modelId]: forModel } });
  }

  async function remove() {
    if (!confirm("Supprimer ce test ?")) return;
    await fetch(`/api/bench/cases/${c.id}`, { method: "DELETE" });
    router.push("/tester");
  }

  const order = models.map((m) => m.id);
  const runs = [...c.runs].sort((a, b) => order.indexOf(a.model_id) - order.indexOf(b.model_id));
  const columns: (Run | { model_id: string; pending: true })[] = [
    ...runs.filter((r) => !running.includes(r.model_id)),
    ...running.map((id) => ({ model_id: id, pending: true as const })),
  ];
  const notRun = models.filter((m) => m.available && !c.runs.some((r) => r.model_id === m.id) && !running.includes(m.id));
  const caseForScore = { ...c, verified: true };

  return (
    <div className="bench">
      <div className="strip">
        {c.photos.map((p) => (
          <a key={p.thumb} href={p.file} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.thumb} alt="" />
          </a>
        ))}
      </div>

      <p className="muted bench-help">
        La colonne <strong>Référence</strong> est la bonne réponse. Elle est pré-remplie par vote des modèles : corrige-la,
        puis valide. Touche une valeur d&apos;un modèle pour la copier dans la référence. Touche le ✓/✗ pour forcer le
        verdict (par exemple, si deux écritures différentes sont toutes les deux justes).
      </p>

      {error && <div className="alert">{error}</div>}

      <div className="table-wrap">
        <table className="compare">
          <thead>
            <tr>
              <th className="sticky">Champ</th>
              <th className="ref-col">Référence</th>
              {columns.map((col) => {
                if ("pending" in col)
                  return (
                    <th key={col.model_id}>
                      {label(col.model_id)}
                      <div className="mini-spinner" />
                    </th>
                  );
                const keyOk = c.reference ? KEY_FIELDS.filter((f) => isCorrect(caseForScore, col, f)).length : null;
                const allOk = c.reference ? SCORED_FIELDS.filter((f) => isCorrect(caseForScore, col, f)).length : null;
                return (
                  <th key={col.model_id}>
                    <div className="model-head">
                      <strong>{label(col.model_id)}</strong>
                      {col.ok ? (
                        <>
                          {keyOk !== null && (
                            <span className={`score ${keyOk === KEY_FIELDS.length ? "good" : keyOk >= KEY_FIELDS.length - 2 ? "mid" : "low"}`}>
                              Clés {keyOk}/{KEY_FIELDS.length} · Tous {allOk}/{SCORED_FIELDS.length}
                            </span>
                          )}
                          <span className="muted small">
                            {usd(col.cost_usd)} · {seconds(col.duration_ms)} · ×{COLLECTION_SIZE} ≈ {usd(col.cost_usd * COLLECTION_SIZE)}
                          </span>
                          <span className={`small ${shouldEscalate(col.extraction) ? "warn-text" : "muted"}`}>
                            Confiance {Math.round((col.extraction?.confiance ?? 0) * 100)} %
                            {shouldEscalate(col.extraction) ? " → passerait à l'expert" : ""}
                          </span>
                        </>
                      ) : (
                        <span className="warn-text small">Échec : {col.error}</span>
                      )}
                      <button className="link-btn" onClick={() => run([col.model_id])}>
                        ↻ Relancer
                      </button>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {SCORED_FIELDS.map((f) => (
              <tr key={f} className={KEY_FIELDS.includes(f) ? "key-row" : ""}>
                <th className="sticky">
                  {FIELD_LABELS[f]}
                  {KEY_FIELDS.includes(f) && <span className="key-dot" title="Champ clé" />}
                </th>
                <td className="ref-col">
                  <RefInput field={f} value={c.reference?.[f]} onChange={(v) => setRefField(f, v)} />
                </td>
                {columns.map((col) => {
                  if ("pending" in col) return <td key={col.model_id} className="pending">…</td>;
                  if (!col.ok || !col.extraction) return <td key={col.model_id} className="ko">—</td>;
                  const value = col.extraction[f];
                  const forced = c.overrides[col.model_id]?.[f];
                  const correct = c.reference ? isCorrect(caseForScore, col, f) : null;
                  const uncertain = col.extraction.champs_incertains.includes(f);
                  return (
                    <td key={col.model_id} className={correct === null ? "" : correct ? "ok" : "ko"}>
                      <button className="cell-value" onClick={() => setRefField(f, value)} title="Copier dans la référence">
                        {display(value)}
                        {uncertain && <span className="unsure" title="Le modèle n'est pas sûr">?</span>}
                      </button>
                      {correct !== null && (
                        <button
                          className={`verdict ${forced !== undefined ? "forced" : ""}`}
                          onClick={() => cycleOverride(col.model_id, f)}
                          title="Forcer juste / faux / automatique"
                        >
                          {correct ? "✓" : "✗"}
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr>
              <th className="sticky">Remarques</th>
              <td className="ref-col" />
              {columns.map((col) => (
                <td key={col.model_id} className="small muted">
                  {"pending" in col ? "" : col.extraction?.remarques ?? ""}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      {notRun.length > 0 && (
        <div className="add-models">
          <span className="muted">Ajouter au comparatif :</span>
          {notRun.map((m) => (
            <button key={m.id} className="chip" onClick={() => run([m.id])}>
              + {m.label}
            </button>
          ))}
        </div>
      )}

      <label className="field">
        <span className="label">Note sur ce test (difficulté, particularité…)</span>
        <input
          type="text"
          defaultValue={c.note ?? ""}
          placeholder="ex. canette japonaise, texte effacé"
          onBlur={(e) => patch({ note: e.target.value || null })}
        />
      </label>

      <div className="row">
        <button
          className="btn ghost small"
          onClick={() => patch({ reference: majorityReference(c.runs, tierOf) })}
          disabled={!c.runs.some((r) => r.ok)}
        >
          Re-proposer la référence (vote)
        </button>
        <button className="btn danger small" onClick={remove}>
          Supprimer ce test
        </button>
        <Link className="btn ghost small" href="/tester/resultats">
          Voir les résultats
        </Link>
      </div>

      <div className="bottom-bar">
        <span className="muted">{c.verified ? "✓ Compté dans les résultats" : "Pas encore compté"}</span>
        {c.verified ? (
          <button className="btn" onClick={() => patch({ verified: false })}>
            Rouvrir
          </button>
        ) : (
          <button className="btn primary" onClick={() => patch({ verified: true })} disabled={!c.reference || running.length > 0}>
            ✓ Référence vérifiée
          </button>
        )}
      </div>
    </div>
  );
}

function RefInput({ field, value, onChange }: { field: ScoredField; value: unknown; onChange: (v: unknown) => void }) {
  if (BOOLS.includes(field)) {
    return (
      <select value={value === true ? "1" : value === false ? "0" : ""} onChange={(e) => onChange(e.target.value === "" ? null : e.target.value === "1")}>
        <option value="">—</option>
        <option value="1">Oui</option>
        <option value="0">Non</option>
      </select>
    );
  }
  const options = ENUMS[field];
  if (options) {
    return (
      <select value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">—</option>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    );
  }
  if (INTS.includes(field)) {
    return (
      <input
        type="number"
        inputMode="numeric"
        value={value === null || value === undefined ? "" : String(value)}
        onChange={(e) => onChange(e.target.value === "" ? null : parseInt(e.target.value, 10))}
      />
    );
  }
  if (field === "langues") return <ListRef value={(value as string[]) ?? []} onChange={onChange} />;
  return <input type="text" value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value || null)} />;
}

function ListRef({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(value.join(", "));
  const joined = value.join(", ");
  const last = useRef(joined);
  // Suit les changements venant de l'extérieur (copie depuis un modèle, vote).
  if (last.current !== joined && text.split(",").map((s) => s.trim()).filter(Boolean).join(", ") !== joined) {
    last.current = joined;
    setText(joined);
  }
  return (
    <input
      type="text"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const list = e.target.value.split(",").map((s) => s.trim()).filter(Boolean);
        last.current = list.join(", ");
        onChange(list);
      }}
    />
  );
}
