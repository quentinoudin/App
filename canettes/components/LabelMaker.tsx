"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { UnwrapResult, unwrapLabel } from "./labelUnwrap";

/** Fabrication d'un habillage en cours (lancée dès que la vidéo est prise). */
export type LabelJob = { promise: Promise<UnwrapResult>; progress: () => number };

export function startLabelJob(file: File): LabelJob {
  let progress = 0;
  const promise = unwrapLabel(file, (f) => (progress = f));
  promise.catch(() => undefined); // l'erreur est affichée par LabelMaker
  return { promise, progress: () => progress };
}

export async function uploadLabel(canId: number, blob: Blob): Promise<string> {
  const form = new FormData();
  form.append("label", blob, "label.jpg");
  const res = await fetch(`/api/cans/${canId}/label`, { method: "PUT", body: form });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Envoi de l'habillage impossible");
  return data.label;
}

type View =
  | { name: "empty" }
  | { name: "working"; progress: number }
  | { name: "done"; url: string; complete: boolean }
  | { name: "error"; message: string };

/**
 * Habillage déroulé : création à partir d'une vidéo, aperçu, refaire / retirer.
 * - Ajout d'une canette : `job` vient du parent, qui l'enverra au moment d'enregistrer.
 * - Fiche existante (`canId`) : l'habillage est envoyé dès qu'il est prêt.
 */
export function LabelMaker({
  job,
  onJob,
  canId,
  existingUrl,
}: {
  job: LabelJob | null;
  onJob: (job: LabelJob | null) => void;
  canId?: number;
  existingUrl?: string | null;
}) {
  const router = useRouter();
  const [view, setView] = useState<View>(existingUrl ? { name: "done", url: existingUrl, complete: true } : { name: "empty" });
  const cameraInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!job) return;
    let cancelled = false;
    let preview: string | null = null;
    setView({ name: "working", progress: job.progress() });
    const timer = setInterval(() => !cancelled && setView({ name: "working", progress: job.progress() }), 300);
    job.promise
      .then(async (r) => {
        clearInterval(timer);
        if (cancelled) return;
        if (canId) {
          setView({ name: "working", progress: 1 });
          const url = await uploadLabel(canId, r.blob);
          if (cancelled) return;
          setView({ name: "done", url, complete: r.complete });
          onJob(null);
          router.refresh();
        } else {
          preview = URL.createObjectURL(r.blob);
          setView({ name: "done", url: preview, complete: r.complete });
        }
      })
      .catch((e) => {
        clearInterval(timer);
        if (!cancelled) setView({ name: "error", message: e instanceof Error ? e.message : "Habillage impossible" });
      });
    return () => {
      cancelled = true;
      clearInterval(timer);
      if (preview) URL.revokeObjectURL(preview);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job]);

  function pick(files: FileList | null) {
    const file = files?.[0];
    if (file) onJob(startLabelJob(file));
  }

  async function remove() {
    if (canId) {
      if (!confirm("Supprimer l'habillage de cette canette ?")) return;
      await fetch(`/api/cans/${canId}/label`, { method: "DELETE" });
      router.refresh();
    }
    onJob(null);
    setView({ name: "empty" });
  }

  const inputs = (
    <>
      <input ref={cameraInput} type="file" accept="video/*" capture="environment" hidden onChange={(e) => { pick(e.target.files); e.target.value = ""; }} />
      <input ref={fileInput} type="file" accept="video/*" hidden onChange={(e) => { pick(e.target.files); e.target.value = ""; }} />
    </>
  );
  const filmButtons = (label: string) => (
    <div className="row">
      <button type="button" className="btn small" onClick={() => cameraInput.current?.click()}>
        🎥 {label}
      </button>
      <button type="button" className="btn small ghost" onClick={() => fileInput.current?.click()}>
        Choisir une vidéo
      </button>
    </div>
  );

  return (
    <section className="section label-maker">
      <h3>Habillage déroulé</h3>
      {inputs}

      {view.name === "empty" && (
        <>
          <p className="muted small">
            Filme la canette qui fait <strong>un tour complet</strong> sur elle-même (idéalement sur un petit plateau
            tournant), téléphone immobile, lumière douce sur le côté. L&apos;étiquette est reconstituée à plat.
          </p>
          {filmButtons("Filmer un tour")}
        </>
      )}

      {view.name === "working" && (
        <div>
          <p className="muted small">Reconstitution de l&apos;étiquette… {Math.round(view.progress * 100)} %</p>
          <progress max={1} value={view.progress} style={{ width: "100%" }} />
        </div>
      )}

      {view.name === "error" && (
        <>
          <div className="alert">{view.message}</div>
          {filmButtons("Refilmer")}
        </>
      )}

      {view.name === "done" && (
        <>
          <div className="label-view">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={view.url} alt="Habillage déroulé de la canette" />
          </div>
          {!view.complete && (
            <p className="alert small">
              La vidéo ne semble pas couvrir un tour complet : l&apos;habillage est peut-être partiel. Refilme en faisant
              faire un tour entier (un peu plus, ce n&apos;est pas grave).
            </p>
          )}
          <div className="row">
            <button type="button" className="btn small" onClick={() => cameraInput.current?.click()}>
              🎥 Refaire
            </button>
            {canId && (
              <a className="btn small ghost" href={view.url} download={`canette-${canId}-habillage.jpg`}>
                Télécharger
              </a>
            )}
            <button type="button" className="btn small ghost" onClick={remove}>
              Retirer
            </button>
          </div>
        </>
      )}
    </section>
  );
}
