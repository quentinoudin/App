"use client";

import { useEffect, useRef, useState } from "react";
import { PreparedImage, extractVideoFrames, prepareImage } from "./imageTools";

export const MAX_IMAGES = 8;

/** Prise de photos / vidéo / choix dans la galerie, avec aperçus. */
export function PhotoPicker({
  images,
  onChange,
  disabled,
  onVideo,
}: {
  images: PreparedImage[];
  onChange: (images: PreparedImage[]) => void;
  disabled?: boolean;
  /** vidéo choisie (gardée pour fabriquer l'habillage et la 3D après l'enregistrement) */
  onVideo?: (file: File) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);

  // Libère les aperçus en mémoire quand on quitte la page.
  const imagesRef = useRef(images);
  imagesRef.current = images;
  useEffect(() => () => imagesRef.current.forEach((i) => URL.revokeObjectURL(i.preview)), []);

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    try {
      const added: PreparedImage[] = [];
      for (const file of Array.from(files)) {
        if (file.type.startsWith("video/")) {
          onVideo?.(file);
          setBusy("Extraction des images de la vidéo…");
          added.push(...(await extractVideoFrames(file, 6, (d, t) => setBusy(`Extraction des images de la vidéo… ${d}/${t}`))));
        } else {
          setBusy("Préparation des photos…");
          added.push(await prepareImage(file));
        }
      }
      onChange([...imagesRef.current, ...added].slice(0, MAX_IMAGES));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impossible de lire ce fichier.");
    } finally {
      setBusy(null);
    }
  }

  const input = (ref: React.RefObject<HTMLInputElement | null>, accept: string, extra: object = {}) => (
    <input
      ref={ref}
      type="file"
      accept={accept}
      hidden
      {...extra}
      onChange={(e) => {
        addFiles(e.target.files);
        e.target.value = "";
      }}
    />
  );
  const off = disabled || !!busy;

  return (
    <div className="capture">
      <p className="hint">
        Prends <strong>4 à 6 photos</strong> : face, dos, les deux côtés, le dessus et <strong>le dessous</strong> (date).
        Ou <strong>filme</strong> la canette posée au centre d&apos;un plateau tournant (un tour et quart, téléphone fixe) :
        la vidéo sert aussi à créer l&apos;habillage et la canette 3D.
      </p>

      {input(photoInput, "image/*", { capture: "environment" })}
      {input(videoInput, "video/*", { capture: "environment" })}
      {input(galleryInput, "image/*,video/*", { multiple: true, "data-testid": "gallery-input" })}

      <div className="capture-buttons">
        <button className="btn primary big-btn" onClick={() => photoInput.current?.click()} disabled={off}>
          📷 Prendre une photo
        </button>
        <button className="btn big-btn" onClick={() => videoInput.current?.click()} disabled={off}>
          🎥 Filmer la canette
        </button>
        <button className="btn ghost" onClick={() => galleryInput.current?.click()} disabled={off}>
          🖼️ Choisir dans la galerie
        </button>
      </div>

      {busy && <p className="muted center">{busy}</p>}
      {error && <div className="alert">{error}</div>}

      {images.length > 0 && (
        <div className="thumbs">
          {images.map((img, i) => (
            <div key={img.preview} className="thumb">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.preview} alt={`Photo ${i + 1}`} />
              <button aria-label="Retirer" onClick={() => onChange(images.filter((_, j) => j !== i))} disabled={disabled}>
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Prépare l'envoi des photos (+ code-barres éventuel) dans un formulaire. */
export function photosFormData(images: PreparedImage[], barcode: string | null): FormData {
  const form = new FormData();
  images.forEach((img, i) => {
    form.append("photo", img.full, `${i}.jpg`);
    form.append("thumb", img.thumb, `${i}_t.jpg`);
  });
  if (barcode) form.append("barcode", barcode);
  return form;
}
