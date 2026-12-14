"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CanFields } from "@/lib/schema";
import { CanForm, Vocab } from "./CanForm";
import { LabelJob, LabelMaker } from "./LabelMaker";

export function CanEditor({
  id,
  initial,
  photos,
  label,
  vocab,
}: {
  id: number;
  initial: CanFields;
  photos: { file: string; thumb: string }[];
  label: string | null;
  vocab: Vocab;
}) {
  const router = useRouter();
  const [fields, setFields] = useState(initial);
  const [status, setStatus] = useState<string | null>(null);
  const [current, setCurrent] = useState(0);
  const [labelJob, setLabelJob] = useState<LabelJob | null>(null);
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

      <LabelMaker job={labelJob} onJob={setLabelJob} canId={id} existingUrl={label} photos={photos.map((p) => p.file)} />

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
