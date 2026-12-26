"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { LabelState } from "@/lib/db";
import { FileActions } from "./ShareButton";

/** Habillage déroulé + accès à la 3D, sur la fiche d'une canette. */
export function LabelSection({ id, initial, mediaBase, title }: { id: number; initial: LabelState; mediaBase: string; title: string }) {
  const [label, setLabel] = useState(initial);
  const [upload, setUpload] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const busy = label.status === "queued" || label.status === "processing";

  // suivi du traitement
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(async () => {
      const res = await fetch(`/api/cans/${id}/habillage`, { cache: "no-store" });
      if (res.ok) setLabel(await res.json());
    }, 2000);
    return () => clearInterval(t);
  }, [busy, id]);

  function send(file: File) {
    setError(null);
    setUpload(0);
    // XMLHttpRequest pour afficher la progression de l'envoi (vidéos lourdes)
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/cans/${id}/habillage`);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (e) => e.lengthComputable && setUpload(e.loaded / e.total);
    xhr.onload = () => {
      setUpload(null);
      try {
        const body = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) setLabel(body);
        else setError(body.error ?? "Envoi refusé");
      } catch {
        setError(`Envoi refusé (${xhr.status})`);
      }
    };
    xhr.onerror = () => { setUpload(null); setError("Envoi interrompu (connexion ?)"); };
    xhr.send(file);
  }

  async function validate() {
    const res = await fetch(`/api/cans/${id}/habillage`, { method: "PATCH" });
    if (res.ok) setLabel(await res.json());
  }

  async function remove() {
    if (!confirm("Supprimer l'habillage de cette canette ?")) return;
    const res = await fetch(`/api/cans/${id}/habillage`, { method: "DELETE" });
    if (res.ok) setLabel(await res.json());
  }

  return (
    <section className="label-section">
      <h2>Habillage et canette 3D</h2>
      {label.status === "review" && label.file ? (
        <>
          <p><strong>Vérifiez l&apos;habillage</strong> : il doit montrer un tour complet, net, sans morceau répété ni coupé.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${mediaBase}${label.file}`} alt="Habillage déroulé" className="label-img" />
          <div className="label-actions">
            <button className="btn primary" onClick={validate}>✓ C&apos;est bon : créer la canette 3D</button>
            <button className="btn small ghost" onClick={() => input.current?.click()}>✗ Refaire avec une autre vidéo</button>
          </div>
        </>
      ) : label.status === "done" && label.file ? (
        <>
          <a href={`${mediaBase}${label.file}`} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${mediaBase}${label.file}`} alt="Habillage déroulé" className="label-img" />
          </a>
          <div className="label-actions">
            <Link href={`/canette/${id}/3d`} className="btn primary">Voir en 3D</Link>

            <button className="btn small ghost" onClick={() => input.current?.click()}>Refaire (filmer ou photothèque)</button>
            <button className="btn small ghost" onClick={remove}>Supprimer</button>
          </div>
          <FileActions what="l'habillage" title={`${title} - habillage`} files={[`${mediaBase}${label.file}`]} />
        </>
      ) : busy ? (
        <div className="label-progress">
          <div className="bar"><span style={{ width: `${Math.round(label.progress * 100)}%` }} /></div>
          <p className="muted">
            {label.step ?? "Traitement"}… {Math.round(label.progress * 100)} %
            <br />Environ une minute. Vous pouvez quitter la page, le calcul continue.
          </p>
        </div>
      ) : upload !== null ? (
        <div className="label-progress">
          <div className="bar"><span style={{ width: `${Math.round(upload * 100)}%` }} /></div>
          <p className="muted">Envoi de la vidéo… {Math.round(upload * 100)} %</p>
        </div>
      ) : (
        <>
          <p className="muted">
            Posez la canette <strong>au centre d&apos;un plateau tournant</strong>, téléphone fixe à environ 25 cm,
            canette entière dans l&apos;image, et filmez <strong>au moins un tour et quart</strong>, bien éclairé.
          </p>
          <button className="btn primary wide" onClick={() => input.current?.click()}>🎥 Créer l&apos;habillage : filmer ou choisir une vidéo</button>
        </>
      )}
      {(error || label.status === "error") && <p className="label-error">{error ?? label.error}</p>}
      <input
        ref={input}
        type="file"
        accept="video/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) send(f);
        }}
      />
    </section>
  );
}
