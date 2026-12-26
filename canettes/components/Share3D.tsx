"use client";

import { FileActions } from "./ShareButton";

/** Image de la canette 3D telle qu'elle est affichée. */
export function Share3D({ title }: { title: string }) {
  return (
    <FileActions
      what="la 3D"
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
