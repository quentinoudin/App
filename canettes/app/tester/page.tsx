import Link from "next/link";
import { listBenchCases } from "@/lib/bench";
import { KEY_FIELDS, isCorrect } from "@/lib/benchScore";
import { modelInfos, PROVIDER_KEYS } from "@/lib/models";
import { mediaUrl } from "@/lib/storage";

export const dynamic = "force-dynamic";

export default function BenchHome() {
  const cases = listBenchCases();
  const models = modelInfos();
  const label = (id: string) => models.find((m) => m.id === id)?.label ?? id;
  const verified = cases.filter((c) => c.verified).length;
  const providers = Object.entries(PROVIDER_KEYS).map(([p, k]) => ({
    ...k,
    ok: models.some((m) => m.provider === p && m.available),
  }));

  return (
    <>
      <header className="topbar">
        <Link href="/" className="back" aria-label="Retour">‹</Link>
        <h1>Comparatif des IA</h1>
      </header>
      <main className="page">
        <section className="section intro">
          <p>
            Fais analyser les mêmes photos par plusieurs modèles, corrige la bonne réponse, et l&apos;outil calcule
            lequel se trompe le moins, pour quel prix. Vise <strong>au moins 20 canettes variées</strong> : séries
            numérotées, canettes étrangères, goûts rares, éditions anciennes.
          </p>
          <ul className="keys">
            {providers.map((p) => (
              <li key={p.env}>
                {p.ok ? "✅" : "⚪"} {p.label}
                {!p.ok && (
                  <span className="muted small">
                    {" "}— ajouter <code>{p.env}</code> dans <code>.env.local</code> (<a href={p.url} target="_blank" rel="noreferrer">clé</a>)
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>

        <div className="row bench-actions">
          <Link href="/tester/nouveau" className="btn primary">＋ Nouveau test</Link>
          <Link href="/tester/resultats" className="btn">📊 Résultats ({verified} vérifié{verified > 1 ? "s" : ""})</Link>
        </div>

        {cases.length === 0 ? (
          <p className="muted center">Aucun test pour l&apos;instant.</p>
        ) : (
          <ul className="bench-list">
            {cases.map((c) => (
              <li key={c.id}>
                <Link href={`/tester/${c.id}`}>
                  {c.photos[0] && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={mediaUrl(c.photos[0].thumb)!} alt="" />
                  )}
                  <div>
                    <strong>
                      Test n° {c.id} {c.verified ? "✓" : <span className="warn-text small">à vérifier</span>}
                    </strong>
                    <span className="muted small">
                      {(c.reference?.personnage_ou_sujet as string) ?? (c.reference?.serie as string) ?? ""}
                      {c.note ? ` · ${c.note}` : ""}
                    </span>
                    <span className="small">
                      {c.runs.map((r) => {
                        const n = c.reference && r.ok ? KEY_FIELDS.filter((f) => isCorrect({ ...c, verified: true }, r, f)).length : null;
                        return (
                          <span key={r.model_id} className={`pill ${!r.ok ? "low" : n === KEY_FIELDS.length ? "good" : ""}`}>
                            {label(r.model_id)} {r.ok ? (n !== null ? `${n}/${KEY_FIELDS.length}` : "") : "échec"}
                          </span>
                        );
                      })}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
