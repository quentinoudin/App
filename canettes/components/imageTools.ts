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

export function drawScaled(source: CanvasImageSource, w: number, h: number, max: number): HTMLCanvasElement {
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
/** Ouvre une vidéo prête à être parcourue image par image (marche aussi sur iPhone). */
export async function openVideo(file: File): Promise<{ video: HTMLVideoElement; duration: number; close: () => void }> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.setAttribute("playsinline", "");
  video.setAttribute("muted", "");
  video.preload = "auto";
  // Certains téléphones (iPhone surtout) ne décodent pas une vidéo qui n'est pas dans la page.
  video.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none";
  document.body.appendChild(video);
  video.src = url;
  video.load();
  const close = () => {
    video.removeAttribute("src");
    video.load();
    video.remove();
    URL.revokeObjectURL(url);
  };
  try {
    await withTimeout(
      new Promise<void>((resolve, reject) => {
        if (video.readyState >= 1) return resolve();
        video.onloadedmetadata = () => resolve();
        video.onerror = () => reject(new Error(UNREADABLE));
      }),
      15000,
      UNREADABLE,
    );
    // Lance puis met en pause : réveille le décodeur sur les navigateurs mobiles.
    await video.play().catch(() => undefined);
    video.pause();
    if (!video.videoWidth || !video.videoHeight) throw new Error(UNREADABLE);
  } catch (e) {
    close();
    throw e;
  }
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
  return { video, duration, close };
}

export async function extractVideoFrames(
  file: File,
  count = 6,
  onProgress?: (done: number, total: number) => void,
): Promise<PreparedImage[]> {
  const { video, duration, close } = await openVideo(file);
  try {
    const candidatesPerSlice = 2;
    const slice = duration / count;
    const out: PreparedImage[] = [];
    const deadline = Date.now() + 60000;

    for (let s = 0; s < count; s++) {
      let best: { t: number; score: number } | null = null;
      for (let c = 0; c < candidatesPerSlice; c++) {
        const t = Math.max(0, Math.min(duration - 0.05, s * slice + ((c + 0.5) * slice) / candidatesPerSlice));
        await seek(video, t);
        // Netteté mesurée sur une petite image : beaucoup plus rapide.
        const score = sharpness(drawScaled(video, video.videoWidth, video.videoHeight, 320));
        if (!best || score > best.score) best = { t, score };
      }
      if (best) {
        await seek(video, best.t);
        out.push(await fromSource(video, video.videoWidth, video.videoHeight));
      }
      onProgress?.(s + 1, count);
      if (Date.now() > deadline) break; // on garde ce qu'on a déjà
    }
    if (out.length === 0) throw new Error(UNREADABLE);
    return out;
  } finally {
    close();
  }
}

const UNREADABLE =
  "Impossible de lire cette vidéo sur ce téléphone (format ou taille). Prends plutôt 4 à 6 photos, ou filme en résolution normale (pas en 4K).";

function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    p.then(
      (v) => (clearTimeout(timer), resolve(v)),
      (e) => (clearTimeout(timer), reject(e)),
    );
  });
}

/** Se place à l'instant t ; n'attend jamais plus de 4 s (certains téléphones n'envoient pas « seeked »). */
export function seek(video: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout>;
    const done = () => {
      clearTimeout(timer);
      video.removeEventListener("seeked", done);
      // Laisse le temps à l'image d'être dessinée.
      requestAnimationFrame(() => resolve());
    };
    timer = setTimeout(done, 4000);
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
