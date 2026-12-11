"use client";

import { useState } from "react";

type Setting = {
  name: string;
  label: string;
  help: string;
  url: string;
  secret: boolean;
  source: "page" | "env" | null;
  display: string | null;
};

export function SettingsForm({ initial, models }: { initial: Setting[]; models: { id: string; label: string }[] }) {
  const [settings, setSettings] = useState(initial);
  const [values, setValues] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<string | null>(null);
  const passwordSet = settings.find((s) => s.name === "APP_PASSWORD")?.source;

  async function save(patch: Record<string, string>) {
    setStatus("Enregistrement…");
    let res: Response;
    try {
      res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ values: patch }),
      });
    } catch {
      return setStatus("Erreur : le serveur ne répond pas (l'ordinateur est-il allumé ?)");
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      return setStatus(`Erreur ${res.status} : ${detail.slice(0, 200) || "enregistrement impossible"}`);
    }
    setSettings(await res.json());
    setValues({});
    setStatus("Enregistré ✓");
  }

  const dirty = Object.keys(values).length > 0;

  return (
    <div className="settings">
      <p className="hint">
        Colle ici tes clés API. Elles restent sur le serveur, dans le dossier des données : elles ne partent jamais sur
        GitHub et ne sont jamais réaffichées en entier.
      </p>
      {!passwordSet && (
        <div className="alert">
          Aucun mot de passe : n&apos;importe qui ayant l&apos;adresse du site peut l&apos;utiliser. Définis-en un avant de
          mettre l&apos;app en ligne.
        </div>
      )}

      {settings.map((s) => (
        <fieldset key={s.name} className="section">
          <legend>{s.label}</legend>
          <div className="setting-state small">
            {s.source === "page" && <span className="pill good">Défini ici{s.display ? ` : ${s.display}` : ""}</span>}
            {s.source === "env" && <span className="pill">Défini dans le fichier .env{s.display ? ` : ${s.display}` : ""}</span>}
            {!s.source && <span className="pill low">Non défini</span>}
          </div>

          {s.name === "MODELE_BASE" ? (
            <select
              value={values[s.name] ?? s.display ?? "claude-opus-5-5"}
              onChange={(e) => setValues({ ...values, [s.name]: e.target.value })}
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          ) : (
            <input
              type={s.secret ? "password" : "text"}
              autoComplete="off"
              placeholder={s.source ? "Nouvelle valeur pour remplacer" : "Coller ici"}
              value={values[s.name] ?? ""}
              onChange={(e) => setValues({ ...values, [s.name]: e.target.value })}
            />
          )}
          {(s.help || s.url) && (
            <p className="muted small">
              {s.help}
              {s.url && (
                <>
                  {" "}
                  <a href={s.url} target="_blank" rel="noreferrer">
                    Ouvrir ↗
                  </a>
                </>
              )}
            </p>
          )}
          {s.source === "page" && (
            <button className="link-btn" onClick={() => save({ [s.name]: "" })}>
              Effacer
            </button>
          )}
        </fieldset>
      ))}

      <div className="bottom-bar">
        <span className="muted">{status ?? (dirty ? "Modifications non enregistrées" : "")}</span>
        <button className="btn primary" onClick={() => save(values)} disabled={!dirty}>
          ✓ Enregistrer
        </button>
      </div>
    </div>
  );
}
