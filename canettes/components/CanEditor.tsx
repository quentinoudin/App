"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CanFields } from "@/lib/schema";
import type { LabelState } from "@/lib/db";
import { CanForm, Vocab } from "./CanForm";
import { LabelSection } from "./LabelSection";
import { ShareButton } from "./ShareButton";
import { FIELD_LABELS, canTitle } from "@/lib/schema";

export function CanEditor({
  id,
  initial,
  photos,
  vocab,
  label,
}: {
  label: LabelState;
  id: number;
  initial: CanFields;
  photos: { file: string; thumb: string; caption?: string }[];
  vocab: Vocab;
}) {
  const router = useRouter();
  const [fields, setFields] = useState(initial);
  const [status, setStatus] = useState<string | null>(null);
  const [current, setCurrent] = useState(0);
  const dirty = JSON.stringify(fields) !== JSON.stringify(initial);

  async function save() {
    setStatus("Enregistrement…");
    const res = await fetch(`/api/cans/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fields }),
    });
    setStatus(res.ok ? "Enregistré ✓" : "Erreur d'enregistrement");
    if (res.ok) router.refresh();
  }

  async function remove() {
    if (!confirm("Supprimer définitivement cette canette et ses photos ?")) return;
    const res = await fetch(`/api/cans/${id}`, { method: "DELETE" });
    if (res.ok) router.push("/");
  }

  return (
    <div className="review">
      {photos.length > 0 && (
        <div className="viewer">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photos[current].file} alt="" className="main-photo" />
          {photos[current].caption && <p className="caption">{photos[current].caption}</p>}
          <div className="strip">
            {photos.map((p, i) => (
              <button key={p.thumb} className={i === current ? "on" : ""} onClick={() => setCurrent(i)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.thumb} alt={`Photo ${i + 1}`} />
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="share-row">
        <ShareButton
          label="Partager la fiche"
          className="btn"
          title={canTitle(fields, id)}
          text={ficheText(fields)}
          files={[...(label.status === "done" && label.file ? [`/api/media/${label.file}`] : []), ...photos.map((p) => p.file)].slice(0, 8)}
        />
      </div>

      <LabelSection id={id} initial={label} mediaBase="/api/media/" />

      <CanForm value={fields} onChange={(f) => { setFields(f); setStatus(null); }} vocab={vocab} />

      <button className="btn danger wide" onClick={remove}>
        Supprimer cette canette
      </button>

      <div className="bottom-bar">
        <span className="muted">{status ?? (dirty ? "Modifications non enregistrées" : "")}</span>
        <button className="btn primary" onClick={save} disabled={!dirty}>
          ✓ Enregistrer
        </button>
      </div>
    </div>
  );
}

/** Texte de la fiche : uniquement les champs remplis. */
function ficheText(f: CanEditorFields) {
  return (Object.keys(FIELD_LABELS) as (keyof CanEditorFields)[])
    .filter((k) => f[k] !== null && f[k] !== undefined && f[k] !== "" && !(Array.isArray(f[k]) && !(f[k] as unknown[]).length))
    .map((k) => {
      const v = f[k];
      return `${FIELD_LABELS[k]} : ${typeof v === "boolean" ? (v ? "oui" : "non") : Array.isArray(v) ? v.join(", ") : v}`;
    })
    .join("\n");
}
type CanEditorFields = Parameters<typeof canTitle>[0] & Record<keyof typeof FIELD_LABELS, unknown>;
