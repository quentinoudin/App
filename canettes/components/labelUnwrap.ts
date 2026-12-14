"use client";

import { Gray, activeSpan, estimateShift, findBarcode, findPeriod, median, temporalStd } from "@/lib/unwrap";
import { openVideo, seek } from "./imageTools";

/** Largeur des images utilisées pour mesurer le mouvement (petites = rapide). */
const ANALYSIS_WIDTH = 360;
/** Hauteur maximale de l'habillage produit. */
const OUTPUT_MAX_HEIGHT = 1000;

export type UnwrapResult = {
  blob: Blob;
  width: number;
  height: number;
  /** false si la vidéo ne couvre pas un tour complet de la canette. */
  complete: boolean;
  /** true si l'habillage a été recalé sur le code-barres (même disposition pour toutes les canettes). */
  anchored: boolean;
};

/** Position du centre du code-barres dans l'habillage recalé (fraction de la largeur, à gauche comme sur les maquettes). */
export const BARCODE_POSITION = 0.06;

export class UnwrapError extends Error {}

export function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function toGray(c: HTMLCanvasElement): Gray {
  const { data } = c.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height);
  const out = new Float32Array(c.width * c.height);
  for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = 0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2];
  return { data: out, width: c.width, height: c.height };
}

/**
 * Reconstitue l'étiquette à plat à partir d'une vidéo de la canette qui tourne sur elle-même.
 * Tout se passe dans le téléphone : rien n'est envoyé.
 */
export async function unwrapLabel(file: File, onProgress?: (fraction: number) => void): Promise<UnwrapResult> {
  const { video, duration, close } = await openVideo(file);
  try {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const aScale = ANALYSIS_WIDTH / vw;
    const aw = Math.round(vw * aScale);
    const ah = Math.round(vh * aScale);
    const analysis = canvas(aw, ah);
    const actx = analysis.getContext("2d", { willReadFrequently: true })!;
    const grab = async (t: number) => {
      await seek(video, Math.max(0, Math.min(duration - 0.05, t)));
      actx.drawImage(video, 0, 0, aw, ah);
      return toGray(analysis);
    };

    // 1. Repérage : où est la canette ? (ce qui bouge pendant la rotation)
    const probe: Gray[] = [];
    for (let i = 0; i < 12; i++) {
      probe.push(await grab(((i + 0.5) * duration) / 12));
      onProgress?.(0.1 * ((i + 1) / 12));
    }
    const all = temporalStd(probe);
    const colSpan = activeSpan(all.cols, 0.3);
    if (!colSpan || colSpan[1] - colSpan[0] < aw * 0.08) {
      throw new UnwrapError(
        "Canette non détectée. Filme-la de près, sur un fond uni, en la faisant tourner sur elle-même sans la déplacer.",
      );
    }
    const axis = Math.round((colSpan[0] + colSpan[1]) / 2);
    const diameter = colSpan[1] - colSpan[0];
    const inner = Math.max(2, Math.round(diameter * 0.25));
    const rows = temporalStd(probe, { x0: axis - inner, x1: axis + inner, y0: 0, y1: ah - 1 }).rows;
    const rowSpan = activeSpan(rows, 0.15) ?? [0, ah - 1];
    const pad = Math.round((rowSpan[1] - rowSpan[0]) * 0.02);
    const y0 = Math.max(0, rowSpan[0] - pad);
    const y1 = Math.min(ah - 1, rowSpan[1] + pad);

    // 2. Parcours de la vidéo. À chaque instant, une seule capture de la zone centrale de la canette
    //    (sinon, pendant la lecture, deux captures successives peuvent tomber sur deux images différentes).
    const srcY0 = y0 / aScale;
    const srcH = (y1 - y0 + 1) / aScale;
    const outScale = Math.min(1, OUTPUT_MAX_HEIGHT / srcH);
    const outH = Math.round(srcH * outScale);
    const factor = outScale / aScale; // pixels de sortie par pixel d'analyse
    const maxShift = Math.max(4, Math.ceil(diameter * 0.15));
    const bandHalf = Math.max(3, Math.round(diameter * 0.08));
    const regionHalf = bandHalf + maxShift + 2; // en pixels d'analyse
    const regionA = { w: regionHalf * 2, h: y1 - y0 + 1 };
    const band = { x0: regionHalf - bandHalf, x1: regionHalf + bandHalf, y0: 0, y1: regionA.h - 1 };
    const snapW = Math.round(regionA.w * factor);
    const center = Math.round(regionHalf * factor); // l'axe de la canette dans la capture
    const src = { x: (axis - regionHalf) / aScale, y: srcY0, w: regionA.w / aScale, h: srcH };
    const small = canvas(regionA.w, regionA.h);
    const sctx = small.getContext("2d", { willReadFrequently: true })!;

    // Bandes à recoller, préparées pour les deux sens de rotation (on saura le bon sens à la fin).
    const strips = { [-1]: [] as HTMLCanvasElement[], [1]: [] as HTMLCanvasElement[] };
    const acc = { [-1]: { total: 0, written: 0 }, [1]: { total: 0, written: 0 } };
    const shifts: number[] = [];
    let prev: { snap: HTMLCanvasElement; gray: Gray } | null = null;

    const processFrame = () => {
      const snap = canvas(snapW, outH);
      snap.getContext("2d")!.drawImage(video, src.x, src.y, src.w, src.h, 0, 0, snapW, outH);
      sctx.drawImage(snap, 0, 0, regionA.w, regionA.h);
      const gray = toGray(small);
      if (prev) {
        const d = estimateShift(prev.gray, gray, band, maxShift).shift * factor;
        shifts.push(d);
        const dir = d < 0 ? -1 : 1;
        const a = acc[dir];
        a.total += Math.abs(d);
        const w = Math.min(center, Math.round(a.total) - a.written);
        a.written += w;
        if (w > 0) {
          // Défilement vers la gauche : la suite de l'étiquette est juste à droite de l'axe.
          const strip = canvas(w, outH);
          strip.getContext("2d")!.drawImage(prev.snap, dir < 0 ? center : center - w, 0, w, outH, 0, 0, w, outH);
          strips[dir].push(strip);
        }
      }
      prev = { snap, gray };
    };

    const fps = 12;
    const played = await playThrough(video, duration, fps, processFrame, (f) => onProgress?.(0.1 + 0.8 * f));
    if (!played) {
      // Navigateur sans lecture image par image : on se déplace dans la vidéo.
      prev = null;
      shifts.length = strips[-1].length = strips[1].length = 0;
      acc[-1] = { total: 0, written: 0 };
      acc[1] = { total: 0, written: 0 };
      const steps = Math.max(40, Math.min(240, Math.round(duration * fps)));
      for (let i = 0; i <= steps; i++) {
        await seek(video, Math.max(0, Math.min(duration - 0.05, (i * duration) / steps)));
        processFrame();
        onProgress?.(0.1 + 0.8 * (i / steps));
      }
    }

    const m = median(shifts);
    if (Math.abs(m) < 0.2) {
      throw new UnwrapError("La canette ne tourne pas assez : fais-lui faire un tour complet en 5 à 15 secondes.");
    }
    const direction = m < 0 ? -1 : 1;
    const parts = strips[direction];
    const total = parts.reduce((s, c) => s + c.width, 0);
    if (total < 20) throw new UnwrapError("Pas assez de rotation détectée dans la vidéo.");

    // 3. Assemblage (dans l'autre sens de rotation, les bandes arrivent de droite à gauche).
    const pano = canvas(total, outH);
    const pctx = pano.getContext("2d")!;
    let x = direction < 0 ? 0 : total;
    for (const part of parts) {
      if (direction < 0) {
        pctx.drawImage(part, x, 0);
        x += part.width;
      } else {
        x -= part.width;
        pctx.drawImage(part, x, 0);
      }
    }

    // 4. Un tour complet ? On cherche où l'étiquette recommence.
    const circumference = Math.PI * diameter * factor;
    const thumb = canvas(total * (64 / outH), 64);
    thumb.getContext("2d")!.drawImage(pano, 0, 0, thumb.width, thumb.height);
    const sGray = toGray(thumb);
    const k = thumb.width / total;
    const win = Math.max(8, Math.round(circumference * 0.12 * k));
    const found = findPeriod(sGray, circumference * 0.7 * k, circumference * 1.4 * k, win);
    let width = total;
    let complete = false;
    if (found && found.score > 0.6) {
      width = Math.round(found.period / k);
      complete = true;
    }
    onProgress?.(1);

    let out = canvas(width, outH);
    out.getContext("2d")!.drawImage(pano, 0, 0, width, outH, 0, 0, width, outH);

    // 5. Même disposition pour toutes les canettes : on fait commencer l'habillage au même endroit,
    //    repéré par le code-barres (possible seulement si on a un tour complet).
    let anchored = false;
    if (complete) {
      const start = barcodeStart(out);
      if (start !== null) {
        out = roll(out, start);
        anchored = true;
      }
    }
    return { blob: await jpeg(out), width, height: outH, complete, anchored };
  } finally {
    close();
  }
}

export function jpeg(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new UnwrapError("Image impossible à créer"))), "image/jpeg", 0.9),
  );
}

/** Décale l'habillage en boucle pour qu'il commence à la colonne `start`. */
export function roll(src: HTMLCanvasElement, start: number): HTMLCanvasElement {
  const w = src.width;
  const s = ((Math.round(start) % w) + w) % w;
  const out = canvas(w, src.height);
  const ctx = out.getContext("2d")!;
  ctx.drawImage(src, s, 0, w - s, src.height, 0, 0, w - s, src.height);
  if (s > 0) ctx.drawImage(src, 0, 0, s, src.height, w - s, 0, s, src.height);
  return out;
}

/** Colonne où faire commencer l'habillage pour placer le code-barres à BARCODE_POSITION, ou null. */
export function barcodeStart(label: HTMLCanvasElement): number | null {
  const h = 160;
  const small = canvas(Math.round((label.width * h) / label.height), h);
  small.getContext("2d")!.drawImage(label, 0, 0, small.width, small.height);
  const found = findBarcode(toGray(small));
  if (!found || found.confidence < 2.5) return null;
  const x = (found.x * label.width) / small.width;
  return x - BARCODE_POSITION * label.width;
}

async function loadCanvas(src: string | Blob): Promise<HTMLCanvasElement> {
  const blob = typeof src === "string" ? await (await fetch(src)).blob() : src;
  const bmp = await createImageBitmap(blob);
  const c = canvas(bmp.width, bmp.height);
  c.getContext("2d")!.drawImage(bmp, 0, 0);
  bmp.close();
  return c;
}

/** Fait commencer un habillage existant à la fraction `start` (0–1) de sa largeur : choix à la main. */
export async function rollLabel(src: string | Blob, start: number): Promise<UnwrapResult> {
  const c = await loadCanvas(src);
  const out = roll(c, start * c.width);
  return { blob: await jpeg(out), width: out.width, height: out.height, complete: true, anchored: true };
}

/** Recale automatiquement un habillage existant sur son code-barres. */
export async function anchorLabel(src: string | Blob): Promise<UnwrapResult | null> {
  const c = await loadCanvas(src);
  const start = barcodeStart(c);
  if (start === null) return null;
  const out = roll(c, start);
  return { blob: await jpeg(out), width: out.width, height: out.height, complete: true, anchored: true };
}

type FrameCallbackVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (now: number, meta: { mediaTime: number }) => void) => number;
};

/**
 * Lit la vidéo du début à la fin et appelle `onFrame` environ `fps` fois par seconde de vidéo.
 * Beaucoup plus rapide que de sauter d'instant en instant. Renvoie false si le navigateur ne sait pas faire.
 */
async function playThrough(
  video: FrameCallbackVideo,
  duration: number,
  fps: number,
  onFrame: () => void,
  onProgress: (fraction: number) => void,
): Promise<boolean> {
  if (typeof video.requestVideoFrameCallback !== "function") return false;
  await seek(video, 0);
  video.playbackRate = 2;
  let frames = 0;
  const ok = await new Promise<boolean>((resolve) => {
    let next = 0;
    let lastFrameAt = Date.now();
    const finish = (result: boolean) => {
      clearInterval(watchdog);
      video.onended = null;
      video.pause();
      resolve(result);
    };
    // Plus aucune image depuis 5 s : la lecture est bloquée.
    const watchdog = setInterval(() => {
      if (Date.now() - lastFrameAt > 5000) finish(frames > 20);
    }, 1000);
    const step = (_now: number, meta: { mediaTime: number }) => {
      lastFrameAt = Date.now();
      if (meta.mediaTime >= next) {
        onFrame();
        frames++;
        next = meta.mediaTime + 1 / fps;
        onProgress(Math.min(1, meta.mediaTime / duration));
      }
      if (meta.mediaTime >= duration - 0.08) return finish(true);
      video.requestVideoFrameCallback!(step);
    };
    video.onended = () => finish(true);
    video.requestVideoFrameCallback!(step);
    video.play().catch(() => finish(false));
  });
  return ok && frames > 20;
}
