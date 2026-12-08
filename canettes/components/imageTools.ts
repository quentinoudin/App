"use client";

/**
 * Traitements faits directement sur le téléphone, avant l'envoi :
 * - réduction des photos (envoi plus rapide, analyse moins chère) ;
 * - extraction d'images nettes depuis une vidéo de la canette qui tourne ;
 * - lecture du code-barres quand le navigateur le permet.
 */

const FULL_MAX = 1568; // taille max conseillée pour l'analyse d'image
const THUMB_MAX = 420;

export type PreparedImage = { full: Blob; thumb: Blob; preview: string };

function drawScaled(source: CanvasImageSource, w: number, h: number, max: number): HTMLCanvasElement {
  const scale = Math.min(1, max / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Conversion impossible"))), "image/jpeg", quality),
  );
}

async function fromSource(source: CanvasImageSource, w: number, h: number): Promise<PreparedImage> {
  const full = await toJpeg(drawScaled(source, w, h, FULL_MAX), 0.86);
  const thumb = await toJpeg(drawScaled(source, w, h, THUMB_MAX), 0.8);
  return { full, thumb, preview: URL.createObjectURL(thumb) };
}

export async function prepareImage(file: File): Promise<PreparedImage> {
  // createImageBitmap applique l'orientation EXIF des photos de téléphone.
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    return await fromSource(bmp, bmp.width, bmp.height);
  } finally {
    bmp.close();
  }
}

/** Variance du Laplacien (approximative) : plus c'est élevé, plus l'image est nette. */
function sharpness(canvas: HTMLCanvasElement): number {
  const small = drawScaled(canvas, canvas.width, canvas.height, 200);
  const { data, width, height } = small.getContext("2d")!.getImageData(0, 0, small.width, small.height);
  const g = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  };
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const lap = 4 * g(x, y) - g(x - 1, y) - g(x + 1, y) - g(x, y - 1) - g(x, y + 1);
      sum += lap;
      sumSq += lap * lap;
      n++;
    }
  }
  return n ? sumSq / n - (sum / n) ** 2 : 0;
}

/**
 * Extrait `count` images d'une vidéo (la canette qui tourne devant l'objectif) :
 * on découpe la vidéo en tranches et on garde l'image la plus nette de chaque tranche.
 */
export async function extractVideoFrames(
  file: File,
  count = 6,
  onProgress?: (done: number, total: number) => void,
): Promise<PreparedImage[]> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error("Vidéo illisible sur ce téléphone"));
    });
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
    const candidatesPerSlice = 3;
    const slice = duration / count;
    const out: PreparedImage[] = [];

    for (let s = 0; s < count; s++) {
      let best: { canvas: HTMLCanvasElement; score: number } | null = null;
      for (let c = 0; c < candidatesPerSlice; c++) {
        const t = Math.min(duration - 0.05, s * slice + ((c + 0.5) * slice) / candidatesPerSlice);
        await seek(video, Math.max(0, t));
        const canvas = drawScaled(video, video.videoWidth, video.videoHeight, FULL_MAX);
        const score = sharpness(canvas);
        if (!best || score > best.score) best = { canvas, score };
      }
      if (best) out.push(await fromSource(best.canvas, best.canvas.width, best.canvas.height));
      onProgress?.(s + 1, count);
    }
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function seek(video: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      video.removeEventListener("seeked", done);
      resolve();
    };
    video.addEventListener("seeked", done);
    video.currentTime = t;
  });
}

type BarcodeDetectorCtor = new (opts: { formats: string[] }) => {
  detect(source: ImageBitmapSource): Promise<{ rawValue: string }[]>;
};

/** Lit un code-barres EAN/UPC sur l'une des photos (Chrome Android ; ignoré ailleurs). */
export async function detectBarcode(images: Blob[]): Promise<string | null> {
  const Ctor = (globalThis as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  if (!Ctor) return null;
  try {
    const detector = new Ctor({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] });
    for (const img of images) {
      const bmp = await createImageBitmap(img);
      try {
        const found = await detector.detect(bmp);
        if (found[0]?.rawValue) return found[0].rawValue;
      } finally {
        bmp.close();
      }
    }
  } catch {
    /* lecteur indisponible : l'IA essaiera de lire les chiffres */
  }
  return null;
}
