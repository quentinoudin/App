"use client";

import { useState } from "react";

/**
 * Partage via le menu du téléphone (WhatsApp, Messages, mail…) ; si le navigateur
 * ne le permet pas (connexion http sur le wifi), les fichiers sont téléchargés.
 */
export function ShareButton({
  label,
  title,
  text,
  files,
  className = "btn small ghost",
}: {
  label: string;
  title: string;
  text?: string;
  /** adresses des images, ou fonction qui les fabrique au moment du clic */
  files: string[] | (() => Promise<File[]>);
  className?: string;
}) {
  const [busy, setBusy] = useState(false);

  async function go() {
    setBusy(true);
    try {
      const list =
        typeof files === "function"
          ? await files()
          : await Promise.all(
              files.map(async (u, i) => {
                const b = await (await fetch(u)).blob();
                return new File([b], `${slug(title)}-${i + 1}.jpg`, { type: b.type || "image/jpeg" });
              }),
            );
      const data: ShareData = { title, text, files: list };
      if (navigator.canShare?.(data)) {
        await navigator.share(data).catch(() => {});
        return;
      }
      // repli : téléchargement des images + texte copié
      if (text) await navigator.clipboard?.writeText(`${title}\n\n${text}`).catch(() => {});
      for (const f of list) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(f);
        a.download = f.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <button className={className} onClick={go} disabled={busy}>
      {busy ? "Préparation…" : `📤 ${label}`}
    </button>
  );
}

function slug(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "canette";
}
