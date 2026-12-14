"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { labelFromPhotos } from "./labelPhotos";
import { UnwrapResult, rollLabel, unwrapLabel } from "./labelUnwrap";

/**
 * Fabrication d'un habillage en cours (lancée dès que la vidéo ou les photos sont prises).
 * `quiet` : lancé automatiquement ; en cas d'échec on n'affiche pas d'erreur.
 */
export type LabelJob = { promise: Promise<UnwrapResult>; progress: () => number; quiet?: boolean };

function job(run: (onProgress: (f: number) => void) => Promise<UnwrapResult>, quiet = false): LabelJob {
  let progress = 0;
  const promise = run((f) => (progress = f));
  promise.catch(() => undefined); // l'erreur est affichée par LabelMaker
  return { promise, progress: () => progress, quiet };
}

export function startLabelJob(file: File): LabelJob {
  return job((p) => unwrapLabel(file, p));
}

/** Habillage à partir des photos prises autour de la canette. */
export function startPhotoLabelJob(photos: (Blob | string)[], quiet = false): LabelJob {
  return job((p) => labelFromPhotos(photos, p), quiet);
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
  | { name: "done"; url: string; complete: boolean; anchored?: boolean }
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
  photos,
}: {
  job: LabelJob | null;
  onJob: (job: LabelJob | null) => void;
  canId?: number;
  existingUrl?: string | null;
  /** Photos de la canette, pour fabriquer l'habillage sans vidéo. */
  photos?: (Blob | string)[];
}) {
  const router = useRouter();
  const [view, setView] = useState<View>(existingUrl ? { name: "done", url: existingUrl, complete: true } : { name: "empty" });
  const cameraInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const lastBlob = useRef<Blob | null>(null);
  const [choosingStart, setChoosingStart] = useState(false);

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
        lastBlob.current = r.blob;
        if (canId) {
          setView({ name: "working", progress: 1 });
          const url = await uploadLabel(canId, r.blob);
          if (cancelled) return;
          setView({ name: "done", url, complete: r.complete, anchored: r.anchored });
          onJob(null);
          router.refresh();
        } else {
          preview = URL.createObjectURL(r.blob);
          setView({ name: "done", url: preview, complete: r.complete, anchored: r.anchored });
        }
      })
      .catch((e) => {
        clearInterval(timer);
        if (cancelled) return;
        if (job.quiet) setView({ name: "empty" });
        else setView({ name: "error", message: e instanceof Error ? e.message : "Habillage impossible" });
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

  /** Touché sur l'image en mode « Choisir le début » : l'habillage recommence à cet endroit. */
  function chooseStart(e: React.MouseEvent<HTMLImageElement>) {
    if (!choosingStart || view.name !== "done") return;
    const rect = e.currentTarget.getBoundingClientRect();
    const fraction = (e.clientX - rect.left) / rect.width;
    setChoosingStart(false);
    const promise = rollLabel(lastBlob.current ?? view.url, fraction);
    promise.catch(() => undefined);
    onJob({ promise, progress: () => 1 });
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
  const canUsePhotos = (photos?.length ?? 0) >= 3;
  const fromPhotos = () => photos && onJob(startPhotoLabelJob(photos));
  const filmButtons = (label: string) => (
    <div className="row">
      {canUsePhotos && (
        <button type="button" className="btn small" onClick={fromPhotos}>
          🖼️ À partir des photos
        </button>
      )}
      <button type="button" className={`btn small${canUsePhotos ? " ghost" : ""}`} onClick={() => cameraInput.current?.click()}>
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
            L&apos;étiquette est reconstituée à plat à partir de <strong>6 photos prises tout autour</strong> de la canette
            (un sixième de tour entre chaque photo, canette debout et en entier), ou d&apos;une vidéo où elle fait un tour
            complet.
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
          {choosingStart && (
            <p className="alert info small">Touche l&apos;image à l&apos;endroit où l&apos;habillage doit commencer.</p>
          )}
          <div className={`label-view${choosingStart ? " choosing" : ""}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={view.url} alt="Habillage déroulé de la canette" onClick={chooseStart} />
          </div>
          {view.complete && view.anchored === false && (
            <p className="alert info small">
              Code-barres non trouvé. Touche « Choisir le début » pour que l&apos;habillage commence au même endroit que
              les autres (juste avant le code-barres ou le texte des ingrédients).
            </p>
          )}
          {!view.complete && (
            <p className="alert small">
              La vidéo ne semble pas couvrir un tour complet : l&apos;habillage est peut-être partiel. Refilme en faisant
              faire un tour entier (un peu plus, ce n&apos;est pas grave).
            </p>
          )}
          <div className="row">
            {canUsePhotos && (
              <button type="button" className="btn small" onClick={fromPhotos}>
                🖼️ Refaire avec les photos
              </button>
            )}
            <button type="button" className="btn small ghost" onClick={() => cameraInput.current?.click()}>
              🎥 {canUsePhotos ? "Avec une vidéo" : "Refaire"}
            </button>
            {view.complete && (
              <button type="button" className="btn small ghost" onClick={() => setChoosingStart(!choosingStart)}>
                {choosingStart ? "Annuler" : "↔︎ Choisir le début"}
              </button>
            )}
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
