"use client";

import { ShareButton } from "./ShareButton";

/** Partage de la vue 3D telle qu'elle est affichée à l'écran. */
export function Share3D({ title }: { title: string }) {
  return (
    <ShareButton
      label="Partager la 3D"
      className="btn small"
      title={title}
      files={async () => {
        const c = document.querySelector<HTMLCanvasElement>(".can3d canvas");
        if (!c) return [];
        const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
        return blob ? [new File([blob], "canette-3d.png", { type: "image/png" })] : [];
      }}
    />
  );
}
