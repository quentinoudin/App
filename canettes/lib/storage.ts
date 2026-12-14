import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, Photo } from "./db";

/** Toutes les images sont sous DATA_DIR/media ; les chemins stockés sont relatifs à ce dossier. */
export const MEDIA_DIR = path.join(DATA_DIR, "media");

export function mediaUrl(rel: string | null | undefined): string | null {
  return rel ? `/api/media/${rel}` : null;
}

/** Résout un chemin relatif en refusant toute sortie du dossier media. */
export function resolveMedia(rel: string): string | null {
  const abs = path.resolve(MEDIA_DIR, rel);
  if (!abs.startsWith(MEDIA_DIR + path.sep)) return null;
  return abs;
}

export type UploadedImage = { full: Buffer; thumb: Buffer };

/** Enregistre les photos d'une analyse en cours (avant validation). */
export function saveDraft(images: UploadedImage[]): { draftId: string; photos: Photo[] } {
  cleanupOldDrafts();
  const draftId = crypto.randomUUID();
  const dir = path.join(MEDIA_DIR, "drafts", draftId);
  fs.mkdirSync(dir, { recursive: true });
  const photos = images.map((img, i) => {
    fs.writeFileSync(path.join(dir, `${i}.jpg`), img.full);
    fs.writeFileSync(path.join(dir, `${i}_t.jpg`), img.thumb);
    return { file: `drafts/${draftId}/${i}.jpg`, thumb: `drafts/${draftId}/${i}_t.jpg` };
  });
  return { draftId, photos };
}

export function draftPhotos(draftId: string): Photo[] {
  if (!/^[0-9a-f-]{36}$/.test(draftId)) return [];
  const dir = path.join(MEDIA_DIR, "drafts", draftId);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => /^\d+\.jpg$/.test(f))
    .sort((a, b) => parseInt(a) - parseInt(b))
    .map((f) => ({ file: `drafts/${draftId}/${f}`, thumb: `drafts/${draftId}/${f.replace(".jpg", "_t.jpg")}` }));
}

/** Déplace les photos d'un brouillon vers le dossier définitif de la canette. */
export function commitDraft(draftId: string, canId: number): Photo[] {
  const photos = draftPhotos(draftId);
  const dest = path.join(MEDIA_DIR, "cans", String(canId));
  fs.mkdirSync(dest, { recursive: true });
  const out = photos.map((p, i) => {
    const file = `cans/${canId}/${i}.jpg`;
    const thumb = `cans/${canId}/${i}_t.jpg`;
    fs.renameSync(path.join(MEDIA_DIR, p.file), path.join(MEDIA_DIR, file));
    fs.renameSync(path.join(MEDIA_DIR, p.thumb), path.join(MEDIA_DIR, thumb));
    return { file, thumb };
  });
  fs.rmSync(path.join(MEDIA_DIR, "drafts", draftId), { recursive: true, force: true });
  return out;
}

/** Enregistre l'habillage déroulé d'une canette (nom horodaté pour éviter le cache) et supprime l'ancien. */
export function saveLabel(canId: number, jpeg: Buffer): string {
  const dir = path.join(MEDIA_DIR, "cans", String(canId));
  fs.mkdirSync(dir, { recursive: true });
  removeLabelFiles(canId);
  const name = `label-${Date.now()}.jpg`;
  fs.writeFileSync(path.join(dir, name), jpeg);
  return `cans/${canId}/${name}`;
}

export function removeLabelFiles(canId: number) {
  const dir = path.join(MEDIA_DIR, "cans", String(canId));
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir)) if (/^label-\d+\.jpg$/.test(f)) fs.rmSync(path.join(dir, f), { force: true });
}

export function removeDraft(draftId: string) {
  if (!/^[0-9a-f-]{36}$/.test(draftId)) return;
  fs.rmSync(path.join(MEDIA_DIR, "drafts", draftId), { recursive: true, force: true });
}

export function removeCanMedia(canId: number) {
  fs.rmSync(path.join(MEDIA_DIR, "cans", String(canId)), { recursive: true, force: true });
}

function cleanupOldDrafts() {
  const root = path.join(MEDIA_DIR, "drafts");
  if (!fs.existsSync(root)) return;
  const limit = Date.now() - 2 * 24 * 3600 * 1000;
  for (const d of fs.readdirSync(root)) {
    const p = path.join(root, d);
    try {
      if (fs.statSync(p).mtimeMs < limit) fs.rmSync(p, { recursive: true, force: true });
    } catch {
      /* déjà supprimé */
    }
  }
}

/** Photos d'un test du comparatif de modèles. */
export function saveBenchImages(caseId: number, images: UploadedImage[]): Photo[] {
  const dir = path.join(MEDIA_DIR, "bench", String(caseId));
  fs.mkdirSync(dir, { recursive: true });
  return images.map((img, i) => {
    fs.writeFileSync(path.join(dir, `${i}.jpg`), img.full);
    fs.writeFileSync(path.join(dir, `${i}_t.jpg`), img.thumb);
    return { file: `bench/${caseId}/${i}.jpg`, thumb: `bench/${caseId}/${i}_t.jpg` };
  });
}

export function removeBenchMedia(caseId: number) {
  fs.rmSync(path.join(MEDIA_DIR, "bench", String(caseId)), { recursive: true, force: true });
}

export function readMedia(rel: string): Buffer {
  const abs = resolveMedia(rel);
  if (!abs) throw new Error("Chemin invalide");
  return fs.readFileSync(abs);
}
