"use client";

import Link from "next/link";
import { useState } from "react";
import { CanFields, EMPTY_MANUAL, Extraction } from "@/lib/schema";
import { CanForm, Vocab } from "./CanForm";
import { PreparedImage, detectBarcode } from "./imageTools";
import { PhotoPicker, photosFormData } from "./PhotoPicker";

type Similar = {
  id: number;
  thumb: string | null;
  collection: string | null;
  serie: string | null;
  personnage_ou_sujet: string | null;
  pays: string | null;
  gout: string;
  volume_ml: number | null;
  quantite: number;
  raison: string;
};

type AnalyzeResult = {
  draftId: string;
  photos: { file: string; thumb: string }[];
  extraction: Extraction | null;
  similar: Similar[];
  error?: string;
};

type Step =
  | { name: "capture" }
  | { name: "analyzing" }
  | { name: "review"; result: AnalyzeResult; fields: CanFields }
  | { name: "saved"; id: number; label: string; increment?: number };

const BLANK: Omit<CanFields, keyof typeof EMPTY_MANUAL> = {
  categorie: "Standard",
  collection: null,
  serie: null,
  annee_serie: null,
  personnage_ou_sujet: null,
  numero_dans_serie: null,
  total_serie: null,
  marque: "Coca-Cola",
  gamme: "Original / Classic",
  sans_sucre: null,
  sans_cafeine: null,
  gout: "Classique",
  pays: null,
  code_pays: null,
  langues: [],
  volume_ml: null,
  format: "Standard",
  annee_estimee: null,
  date_peremption: null,
  code_barres: null,
  texte_lu: "",
  description: "",
};

const LAST_PLACE_KEY = "canettes:dernier-emplacement";

function fieldsFrom(x: Extraction | null): CanFields {
  const emplacement = typeof window !== "undefined" ? localStorage.getItem(LAST_PLACE_KEY) : null;
  const manual = { ...EMPTY_MANUAL, emplacement: emplacement || null };
  if (!x) return { ...BLANK, ...manual };
  const { champs_incertains: _c, confiance: _f, remarques: _r, ...rest } = x;
  return { ...rest, ...manual };
}

function canLabel(f: Pick<CanFields, "collection" | "serie" | "personnage_ou_sujet" | "pays" | "gout">) {
  return [f.personnage_ou_sujet, f.serie ?? f.collection, f.gout !== "Classique" ? f.gout : null, f.pays]
    .filter(Boolean)
    .join(" · ") || "Canette";
}

export function AddFlow({ vocab }: { vocab: Vocab }) {
  const [images, setImages] = useState<PreparedImage[]>([]);
  const [step, setStep] = useState<Step>({ name: "capture" });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [video, setVideo] = useState<File | null>(null);
  const [labelUpload, setLabelUpload] = useState<{ progress: number; error?: string; done?: boolean } | null>(null);

  /** Envoie la vidéo filmée pour fabriquer l'habillage et la 3D de la canette enregistrée. */
  function sendVideo(canId: number, file: File) {
    setLabelUpload({ progress: 0 });
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/cans/${canId}/habillage`);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (e) => e.lengthComputable && setLabelUpload({ progress: e.loaded / e.total });
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) setLabelUpload({ progress: 1, done: true });
      else {
        let msg = `Envoi refusé (${xhr.status})`;
        try { msg = JSON.parse(xhr.responseText).error ?? msg; } catch { /* réponse non JSON */ }
        setLabelUpload({ progress: 0, error: msg });
      }
    };
    xhr.onerror = () => setLabelUpload({ progress: 0, error: "Envoi de la vidéo interrompu" });
    xhr.send(file);
  }

  async function analyze() {
    setError(null);
    setStep({ name: "analyzing" });
    try {
      const barcode = await detectBarcode(images.map((i) => i.full));
      const form = photosFormData(images, barcode);

      const res = await fetch("/api/analyze", { method: "POST", body: form });
      const data = (await res.json()) as AnalyzeResult | { error: string };
      if (!res.ok || !("draftId" in data)) throw new Error(data.error ?? "Envoi impossible");
      setStep({ name: "review", result: data, fields: fieldsFrom(data.extraction) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Envoi impossible, vérifie la connexion.");
      setStep({ name: "capture" });
    }
  }

  async function save() {
    if (step.name !== "review") return;
    setBusy("Enregistrement…");
    setError(null);
    try {
      const res = await fetch("/api/cans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draftId: step.result.draftId, fields: step.fields, ai: step.result.extraction }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Enregistrement impossible");
      if (step.fields.emplacement) localStorage.setItem(LAST_PLACE_KEY, step.fields.emplacement);
      setStep({ name: "saved", id: data.id, label: canLabel(step.fields) });
      if (video) sendVideo(data.id, video);
      window.scrollTo({ top: 0 });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Enregistrement impossible");
    } finally {
      setBusy(null);
    }
  }

  async function addCopy(s: Similar) {
    if (step.name !== "review") return;
    setBusy("Ajout d'un exemplaire…");
    try {
      const res = await fetch(`/api/cans/${s.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "increment", draftId: step.result.draftId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setStep({ name: "saved", id: s.id, label: canLabel(s), increment: data.quantite });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
    } finally {
      setBusy(null);
    }
  }

  function reset() {
    setImages([]);
    setVideo(null);
    setLabelUpload(null);
    setError(null);
    setStep({ name: "capture" });
    window.scrollTo({ top: 0 });
  }

  if (step.name === "analyzing") {
    return (
      <div className="center-screen">
        <div className="spinner" />
        <p className="big">L&apos;IA examine la canette…</p>
        <p className="muted">Ça prend en général 10 à 40 secondes.</p>
      </div>
    );
  }

  if (step.name === "saved") {
    return (
      <div className="center-screen">
        <div className="check">✓</div>
        <p className="big">
          {step.increment ? `Exemplaire ajouté (${step.increment} au total)` : "Canette enregistrée"}
        </p>
        <p className="muted">{step.label}</p>
        {labelUpload && (
          <div className="label-progress wide-block">
            {labelUpload.error ? (
              <p className="label-error">Habillage 3D : {labelUpload.error}</p>
            ) : labelUpload.done ? (
              <p className="muted">🧊 Habillage et canette 3D en préparation (environ une minute) : visibles sur la fiche.</p>
            ) : (
              <>
                <div className="bar"><span style={{ width: `${Math.round(labelUpload.progress * 100)}%` }} /></div>
                <p className="muted">Envoi de la vidéo pour l&apos;habillage 3D… {Math.round(labelUpload.progress * 100)} % (reste sur cette page)</p>
              </>
            )}
          </div>
        )}
        <button className="btn primary wide" onClick={reset} disabled={!!labelUpload && !labelUpload.done && !labelUpload.error}>
          📷 Ajouter la suivante
        </button>
        <Link className="btn wide" href={`/canette/${step.id}`}>
          {labelUpload?.done ? "Voir la fiche et la 3D" : "Voir la fiche"}
        </Link>
        <Link className="btn ghost wide" href="/">
          Retour à la collection
        </Link>
      </div>
    );
  }

  if (step.name === "review") {
    const { result, fields } = step;
    const x = result.extraction;
    return (
      <div className="review">
        <div className="strip">
          {result.photos.map((p) => (
            <a key={p.thumb} href={p.file} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.thumb} alt="" />
            </a>
          ))}
        </div>

        {result.error && <div className="alert">{result.error} Remplis la fiche à la main.</div>}
        {error && <div className="alert">{error}</div>}

        {x && (
          <div className="ai-summary">
            <span className={`badge ${x.confiance >= 0.8 ? "good" : x.confiance >= 0.5 ? "mid" : "low"}`}>
              Confiance {Math.round(x.confiance * 100)} %
            </span>
            {x.champs_incertains.length > 0 && (
              <span className="muted"> · {x.champs_incertains.length} champ(s) à vérifier en orange</span>
            )}
            {x.remarques && <p className="remark">💡 {x.remarques}</p>}
          </div>
        )}

        {result.similar.length > 0 && (
          <div className="similar">
            <h3>Tu as peut-être déjà cette canette</h3>
            {result.similar.map((s) => (
              <div key={s.id} className="similar-item">
                {s.thumb ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.thumb} alt="" />
                ) : (
                  <div className="noimg" />
                )}
                <div className="info">
                  <strong>{canLabel(s)}</strong>
                  <span className="muted">
                    {s.raison} · {s.quantite} ex.
                  </span>
                  <div className="row">
                    <button className="btn small" onClick={() => addCopy(s)} disabled={!!busy}>
                      C&apos;est la même : +1
                    </button>
                    <Link className="btn small ghost" href={`/canette/${s.id}`} target="_blank">
                      Voir
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <CanForm
          value={fields}
          onChange={(f) => setStep({ ...step, fields: f })}
          uncertain={x?.champs_incertains ?? []}
          vocab={vocab}
        />

        <div className="bottom-bar">
          <button className="btn ghost" onClick={reset} disabled={!!busy}>
            Annuler
          </button>
          <button className="btn primary" onClick={save} disabled={!!busy}>
            {busy ?? "✓ Enregistrer"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <PhotoPicker images={images} onChange={setImages} disabled={!!busy} onVideo={setVideo} />
      {error && <div className="alert">{error}</div>}
      {images.length > 0 && (
        <div className="bottom-bar">
          <span className="muted">{images.length} photo(s)</span>
          <button className="btn primary" onClick={analyze} disabled={!!busy}>
            ✨ Analyser
          </button>
        </div>
      )}
    </>
  );
}
