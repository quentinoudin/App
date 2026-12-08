"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { usd } from "@/lib/format";
import { PreparedImage, detectBarcode } from "./imageTools";
import { PhotoPicker, photosFormData } from "./PhotoPicker";

export type ModelInfo = {
  id: string;
  label: string;
  provider: string;
  price: { input: number; output: number };
  tier: number;
  note: string | null;
  available: boolean;
  keyEnv: string;
  keyUrl: string;
};

export function BenchNew({ models, mock }: { models: ModelInfo[]; mock: boolean }) {
  const router = useRouter();
  const [images, setImages] = useState<PreparedImage[]>([]);
  const [selected, setSelected] = useState<string[]>(models.filter((m) => m.available).map((m) => m.id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function launch() {
    setBusy(true);
    setError(null);
    try {
      const barcode = await detectBarcode(images.map((i) => i.full));
      const res = await fetch("/api/bench/cases", { method: "POST", body: photosFormData(images, barcode) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Envoi impossible");
      router.push(`/tester/${data.id}?run=${selected.join(",")}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Envoi impossible");
      setBusy(false);
    }
  }

  return (
    <>
      {mock && <div className="alert info">Mode simulation (AI_MOCK=1) : les réponses des modèles sont factices.</div>}
      <PhotoPicker images={images} onChange={setImages} disabled={busy} />

      <fieldset className="section models-pick">
        <legend>Modèles à comparer</legend>
        {models.map((m) => (
          <label key={m.id} className={`model-option ${m.available ? "" : "disabled"}`}>
            <input
              type="checkbox"
              disabled={!m.available}
              checked={selected.includes(m.id)}
              onChange={(e) =>
                setSelected((s) => (e.target.checked ? [...s, m.id] : s.filter((x) => x !== m.id)))
              }
            />
            <span>
              <strong>{m.label}</strong>
              <span className="muted">
                {" "}
                · {usd(m.price.input)} / {usd(m.price.output)} par M de jetons
              </span>
              {!m.available && (
                <span className="muted small">
                  <br />
                  Clé manquante : <code>{m.keyEnv}</code> (
                  <a href={m.keyUrl} target="_blank" rel="noreferrer">
                    obtenir une clé
                  </a>
                  )
                </span>
              )}
              {m.note && (
                <span className="muted small">
                  <br />
                  {m.note}
                </span>
              )}
            </span>
          </label>
        ))}
      </fieldset>

      {error && <div className="alert">{error}</div>}

      {images.length > 0 && (
        <div className="bottom-bar">
          <span className="muted">
            {images.length} photo(s) · {selected.length} modèle(s)
          </span>
          <button className="btn primary" onClick={launch} disabled={busy || selected.length === 0}>
            {busy ? "Envoi…" : "⚖️ Comparer"}
          </button>
        </div>
      )}
    </>
  );
}
