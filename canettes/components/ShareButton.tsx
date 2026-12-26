"use client";

import { useState } from "react";

type Files = string[] | (() => Promise<File[]>);

async function resolve(files: Files, name: string): Promise<File[]> {
  if (typeof files === "function") return files();
  return Promise.all(
    files.map(async (u, i) => {
      const b = await (await fetch(u)).blob();
      return new File([b], `${name}${files.length > 1 ? `-${i + 1}` : ""}.jpg`, { type: b.type || "image/jpeg" });
    }),
  );
}

export function slug(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "canette";
}

/**
 * Deux boutons : « Télécharger » (enregistre l'image) et « Partager »
 * (ouvre le menu du téléphone : Messages, WhatsApp, mail…).
 */
export function FileActions({ what, title, text, files }: { what: string; title: string; text?: string; files: Files }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function download() {
    setBusy("dl"); setMsg(null);
    try {
      for (const f of await resolve(files, slug(title))) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(f);
        a.download = f.name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      }
    } finally { setBusy(null); }
  }

  async function share() {
    setBusy("sh"); setMsg(null);
    try {
      if (!navigator.share) {
        setMsg("Le menu de partage du téléphone n'est disponible que sur une adresse sécurisée (https), pas sur http://192.168… : utilisez « Télécharger » en attendant la mise en ligne.");
        return;
      }
      const list = await resolve(files, slug(title));
      const data: ShareData = { title, text, files: list };
      if (!navigator.canShare?.(data)) delete data.files;
      await navigator.share(data).catch(() => {});
    } finally { setBusy(null); }
  }

  return (
    <div className="file-actions">
      <button className="btn small" onClick={download} disabled={!!busy}>{busy === "dl" ? "…" : `⬇️ Télécharger ${what}`}</button>
      <button className="btn small" onClick={share} disabled={!!busy}>{busy === "sh" ? "…" : `📤 Partager ${what}`}</button>
      {msg && <p className="muted small-note">{msg}</p>}
    </div>
  );
}
