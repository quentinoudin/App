import Link from "next/link";
import { listBenchCases } from "@/lib/bench";
import { ESCALATION_CONFIDENCE, KEY_FIELDS, SCORED_FIELDS, cascadeStats, modelStats } from "@/lib/benchScore";
import { COLLECTION_SIZE, pct, seconds, usd } from "@/lib/format";
import { MODELS } from "@/lib/models";
import { FIELD_LABELS } from "@/lib/schema";

export const dynamic = "force-dynamic";

const label = (id: string) => MODELS.find((m) => m.id === id)?.label ?? id;

function heat(x: number) {
  if (x >= 0.95) return "h-good";
  if (x >= 0.8) return "h-mid";
  return "h-low";
}

export default function ResultsPage() {
  const cases = listBenchCases();
  const ids = MODELS.map((m) => m.id);
  const singles = modelStats(cases, ids).sort((a, b) => b.keyAccuracy - a.keyAccuracy || a.avgCost - b.avgCost);
  const tier = (id: string) => MODELS.find((m) => m.id === id)?.tier ?? 0;
  // On ne garde que les combinaisons où l'expert est plus fort que le modèle de base.
  const cascades = cascadeStats(cases, ids).filter((c) => tier(c.expert) > tier(c.base));
  const verified = cases.filter((c) => c.verified).length;

  // « Meilleur rapport » : la solution la moins chère qui reste à moins de 2 points de la meilleure exactitude.
  type Option = { name: string; keyAccuracy: number; avgCost: number };
  const options: Option[] = [
    ...singles.map((s) => ({ name: label(s.model_id), keyAccuracy: s.keyAccuracy, avgCost: s.avgCost })),
    ...cascades.map((c) => ({ name: `${label(c.base)} → ${label(c.expert)}`, keyAccuracy: c.keyAccuracy, avgCost: c.avgCost })),
  ];
  const bestAcc = Math.max(0, ...options.map((o) => o.keyAccuracy));
  const pick = options.filter((o) => o.keyAccuracy >= bestAcc - 0.02).sort((a, b) => a.avgCost - b.avgCost)[0];

  return (
    <>
      <header className="topbar">
        <Link href="/tester" className="back" aria-label="Retour">‹</Link>
        <h1>Résultats</h1>
      </header>
      <main className="page wide">
        <p className="stats">
          <strong>{verified}</strong> test{verified > 1 ? "s" : ""} vérifié{verified > 1 ? "s" : ""} sur {cases.length}
        </p>
        {verified < 15 && (
          <div className="alert info">
            Avec moins de 15 à 20 canettes vérifiées, les écarts entre modèles peuvent être dus au hasard. Continue les tests
            avant de trancher.
          </div>
        )}

        {pick && (
          <div className="callout">
            <span className="muted small">Meilleur rapport qualité / prix pour l&apos;instant</span>
            <strong>{pick.name}</strong>
            <span>
              {pct(pick.keyAccuracy)} de champs clés justes · {usd(pick.avgCost)} par canette · ≈{" "}
              {usd(pick.avgCost * COLLECTION_SIZE)} pour {COLLECTION_SIZE} canettes
            </span>
          </div>
        )}

        <h2>Modèles seuls</h2>
        <div className="table-wrap">
          <table className="results">
            <thead>
              <tr>
                <th>Modèle</th>
                <th>Champs clés justes</th>
                <th>Tous les champs</th>
                <th>Coût / canette</th>
                <th>× {COLLECTION_SIZE}</th>
                <th>Temps</th>
                <th>Irait à l&apos;expert</th>
                <th>Échecs</th>
                <th>Tests</th>
              </tr>
            </thead>
            <tbody>
              {singles.map((s) => (
                <tr key={s.model_id}>
                  <th>{label(s.model_id)}</th>
                  <td className={heat(s.keyAccuracy)}>{pct(s.keyAccuracy)}</td>
                  <td>{pct(s.allAccuracy)}</td>
                  <td>{usd(s.avgCost)}</td>
                  <td>{usd(s.avgCost * COLLECTION_SIZE)}</td>
                  <td>{seconds(s.avgDurationMs)}</td>
                  <td>{pct(s.escalationRate)}</td>
                  <td>{s.failures}</td>
                  <td>{s.cases}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2>Combinaisons « base → expert »</h2>
        <p className="muted small">
          Simulation : le modèle de base analyse tout ; on passe à l&apos;expert si sa confiance est sous{" "}
          {pct(ESCALATION_CONFIDENCE)}, s&apos;il doute d&apos;un champ clé, ou s&apos;il échoue. Champs clés :{" "}
          {KEY_FIELDS.map((f) => FIELD_LABELS[f]).join(", ")}.
        </p>
        <div className="table-wrap">
          <table className="results">
            <thead>
              <tr>
                <th>Base → expert</th>
                <th>Champs clés justes</th>
                <th>Tous les champs</th>
                <th>Passages à l&apos;expert</th>
                <th>Coût / canette</th>
                <th>× {COLLECTION_SIZE}</th>
                <th>Tests</th>
              </tr>
            </thead>
            <tbody>
              {cascades.slice(0, 20).map((c) => (
                <tr key={`${c.base}-${c.expert}`}>
                  <th>
                    {label(c.base)} → {label(c.expert)}
                  </th>
                  <td className={heat(c.keyAccuracy)}>{pct(c.keyAccuracy)}</td>
                  <td>{pct(c.allAccuracy)}</td>
                  <td>{pct(c.escalationRate)}</td>
                  <td>{usd(c.avgCost)}</td>
                  <td>{usd(c.avgCost * COLLECTION_SIZE)}</td>
                  <td>{c.cases}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2>Où chaque modèle se trompe</h2>
        <div className="table-wrap">
          <table className="results heatmap">
            <thead>
              <tr>
                <th>Champ</th>
                {singles.map((s) => (
                  <th key={s.model_id}>{label(s.model_id)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SCORED_FIELDS.map((f) => (
                <tr key={f}>
                  <th>
                    {FIELD_LABELS[f]}
                    {KEY_FIELDS.includes(f) && <span className="key-dot" />}
                  </th>
                  {singles.map((s) => (
                    <td key={s.model_id} className={heat(s.fieldAccuracy[f])}>
                      {pct(s.fieldAccuracy[f])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">
          Les coûts sont calculés avec les prix indiqués dans <code>lib/models.ts</code> : vérifie-les sur le site de chaque
          fournisseur.
        </p>
      </main>
    </>
  );
}
