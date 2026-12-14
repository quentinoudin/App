"use client";

import { Gray, alignPieces, detectCan } from "@/lib/unwrap";
import { UnwrapError, UnwrapResult, barcodeStart, canvas, jpeg, roll, toGray } from "./labelUnwrap";

/**
 * Habillage à partir de photos prises autour de la canette (sans plateau ni trépied).
 *
 * 1. Dans chaque photo, on repère la canette et on « déroule » sa partie centrale
 *    (une canette est un cylindre : on corrige l'écrasement sur les côtés).
 * 2. On recolle les morceaux dans l'ordre des photos, comme un panorama, en cherchant
 *    où chaque morceau recouvre le précédent.
 * 3. Quand le dernier morceau retombe sur le premier, on a fait le tour : on referme.
 */

/** Hauteur de travail de l'habillage. */
const OUT_H = 800;
/** Partie de la canette gardée dans chaque photo : ±62° autour du centre (au-delà, c'est trop écrasé). */
const HALF_ANGLE = (62 * Math.PI) / 180;
/** Hauteur des petites images utilisées pour l'alignement. */
const SMALL_H = 90;

type Piece = {
  canvas: HTMLCanvasElement; // morceau déroulé, hauteur OUT_H
  radius: number; // rayon de la canette, en pixels de l'habillage
};

async function loadBitmap(src: Blob | string): Promise<ImageBitmap> {
  const blob = typeof src === "string" ? await (await fetch(src)).blob() : src;
  return createImageBitmap(blob, { imageOrientation: "from-image" });
}

/** Déroule la partie centrale de la canette d'une photo, ou null si pas de canette debout. */
function unwrapPhoto(bmp: ImageBitmap): Piece | null {
  const aw = 480;
  const scale = aw / bmp.width;
  const ah = Math.round(bmp.height * scale);
  const small = canvas(aw, ah);
  small.getContext("2d", { willReadFrequently: true })!.drawImage(bmp, 0, 0, aw, ah);
  const can = detectCan(toGray(small));
  if (!can) return null;
  const left = can.left / scale;
  const right = can.right / scale;
  const top = can.top / scale;
  const bottom = can.bottom / scale;
  const R = (right - left) / 2;
  const cx = (left + right) / 2;
  const k = OUT_H / (bottom - top); // pixels d'habillage par pixel de photo
  const radius = R * k;
  const width = Math.round(2 * HALF_ANGLE * radius);
  if (width < 40) return null;
  const out = canvas(width, OUT_H);
  const ctx = out.getContext("2d")!;
  // Chaque colonne de l'habillage correspond à un angle autour de la canette.
  for (let j = 0; j < width; j++) {
    const t0 = -HALF_ANGLE + (2 * HALF_ANGLE * j) / width;
    const t1 = -HALF_ANGLE + (2 * HALF_ANGLE * (j + 1)) / width;
    const x0 = cx + R * Math.sin(t0);
    const x1 = cx + R * Math.sin(t1);
    ctx.drawImage(bmp, x0, top, Math.max(0.5, x1 - x0), bottom - top, j, 0, 1, OUT_H);
  }
  return { canvas: out, radius };
}

function grayOf(c: HTMLCanvasElement, h: number): Gray {
  const s = canvas((c.width * h) / c.height, h);
  s.getContext("2d")!.drawImage(c, 0, 0, s.width, s.height);
  return toGray(s);
}

type Match = { dx: number; dy: number; score: number };

/**
 * Où se place le morceau b par rapport au morceau a, pour chacun des deux sens de rotation
 * (b à droite de a, ou b à gauche). Les deux sont mesurés car une étiquette peut contenir
 * deux motifs identiques : c'est le sens commun à toute la série qui tranche.
 */
function matchBothWays(a: Piece, b: Piece): { right: Match; left: Match } {
  const ga = grayOf(a.canvas, SMALL_H);
  const gb = grayOf(b.canvas, SMALL_H);
  const minOverlap = Math.round(ga.width * 0.15);
  const maxDy = Math.round(SMALL_H * 0.05);
  const right = alignPieces(ga, gb, { minOverlap, maxDy, dxRange: [1, ga.width - minOverlap] });
  const left = alignPieces(ga, gb, { minOverlap, maxDy, dxRange: [-(gb.width - minOverlap), -1] });
  return { right, left };
}

/** Affinage d'une position grossière sur des images plus grandes ; résultat en pixels d'habillage. */
function refine(a: Piece, b: Piece, coarse: Match): Match {
  const H2 = 270;
  const f = H2 / SMALL_H;
  const fa = grayOf(a.canvas, H2);
  const fb = grayOf(b.canvas, H2);
  const fine = alignPieces(fa, fb, {
    minOverlap: Math.round(fa.width * 0.1),
    maxDy: 0,
    dxRange: [Math.round(coarse.dx * f - f - 2), Math.round(coarse.dx * f + f + 2)],
    dyRange: [Math.round(coarse.dy * f - f - 1), Math.round(coarse.dy * f + f + 1)],
  });
  const k = OUT_H / H2;
  return { dx: fine.dx * k, dy: fine.dy * k, score: fine.score };
}

/** Assemble les morceaux (moyenne pondérée : le centre de chaque photo, le moins déformé, compte le plus). */
function composite(pieces: Piece[], xs: number[], ys: number[], period: number | null): HTMLCanvasElement {
  const minX = Math.min(...xs);
  const maxX = Math.max(...pieces.map((p, i) => xs[i] + p.canvas.width));
  const W = period ? Math.round(period) : Math.ceil(maxX - minX);
  const acc = new Float32Array(W * OUT_H * 3);
  const wsum = new Float32Array(W * OUT_H);
  pieces.forEach((p, i) => {
    const { data } = p.canvas.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, p.canvas.width, OUT_H);
    const pw = p.canvas.width;
    const ox = Math.round(xs[i] - minX);
    const oy = Math.round(ys[i]);
    for (let x = 0; x < pw; x++) {
      const weight = Math.max(0.01, 1 - Math.abs((2 * x) / pw - 1)) ** 4;
      let X = ox + x;
      if (period) X = ((X % W) + W) % W;
      else if (X < 0 || X >= W) continue;
      for (let y = 0; y < OUT_H; y++) {
        const sy = y - oy;
        if (sy < 0 || sy >= OUT_H) continue;
        const si = (sy * pw + x) * 4;
        const di = y * W + X;
        acc[di * 3] += data[si] * weight;
        acc[di * 3 + 1] += data[si + 1] * weight;
        acc[di * 3 + 2] += data[si + 2] * weight;
        wsum[di] += weight;
      }
    }
  });
  const out = canvas(W, OUT_H);
  const ctx = out.getContext("2d")!;
  const img = ctx.createImageData(W, OUT_H);
  for (let i = 0; i < W * OUT_H; i++) {
    const w = wsum[i];
    img.data[i * 4 + 3] = 255;
    if (w > 0) {
      img.data[i * 4] = acc[i * 3] / w;
      img.data[i * 4 + 1] = acc[i * 3 + 1] / w;
      img.data[i * 4 + 2] = acc[i * 3 + 2] / w;
    } else {
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 235; // trou : gris clair
    }
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

export async function labelFromPhotos(
  photos: (Blob | string)[],
  onProgress?: (fraction: number) => void,
): Promise<UnwrapResult> {
  // 1. Déroulage de chaque photo (les photos du dessus / dessous sont écartées d'elles-mêmes).
  const pieces: Piece[] = [];
  for (let i = 0; i < photos.length; i++) {
    const bmp = await loadBitmap(photos[i]);
    try {
      const p = unwrapPhoto(bmp);
      if (p) pieces.push(p);
    } finally {
      bmp.close();
    }
    onProgress?.((0.4 * (i + 1)) / photos.length);
  }
  if (pieces.length < 2) {
    throw new UnwrapError(
      "Canette non repérée sur les photos. Prends-la debout, en entier, bien droite, sur un fond uni qui contraste avec elle.",
    );
  }

  // 2. Recollage dans l'ordre des photos, y compris de la dernière vers la première (fermeture du tour).
  const n = pieces.length;
  const pairs = pieces.map((p, i) => matchBothWays(p, pieces[(i + 1) % n]));
  onProgress?.(0.7);
  // Sens de rotation : celui qui recolle le mieux l'ensemble de la série.
  const sumRight = pairs.reduce((s, m) => s + Math.max(0, m.right.score), 0);
  const sumLeft = pairs.reduce((s, m) => s + Math.max(0, m.left.score), 0);
  const dir = sumRight >= sumLeft ? "right" : "left";
  const MIN_SCORE = 0.4;
  const steps: (Match | null)[] = pairs.map((m, i) =>
    m[dir].score >= MIN_SCORE ? refine(pieces[i], pieces[(i + 1) % n], m[dir]) : null,
  );
  const good = steps.slice(0, n - 1).filter((m): m is Match => !!m);
  if (good.length === 0) {
    throw new UnwrapError(
      "Les photos ne se recouvrent pas assez. Fais tourner la canette d'un sixième de tour seulement entre deux photos.",
    );
  }
  // Une paire qui ne recolle pas : on suppose une rotation habituelle (pas mesurée).
  const typical = good.map((m) => m.dx).sort((x, y) => x - y)[Math.floor(good.length / 2)];
  const xs = [0];
  const ys = [0];
  for (let i = 0; i < n - 1; i++) {
    xs.push(xs[i] + (steps[i]?.dx ?? typical));
    ys.push(ys[i] + (steps[i]?.dy ?? 0));
  }
  const yMin = Math.min(...ys);
  for (let i = 0; i < ys.length; i++) ys[i] -= yMin;
  onProgress?.(0.85);

  // 3. Tour complet si la dernière photo recolle sur la première : la circonférence est la somme des pas.
  const closing = steps[n - 1];
  const radius = pieces.reduce((s, p) => s + p.radius, 0) / n;
  const circumference = 2 * Math.PI * radius;
  let period: number | null = null;
  if (closing && n >= 3) {
    const total = Math.abs(xs[n - 1] + closing.dx);
    if (total > circumference * 0.7 && total < circumference * 1.35) period = total;
  }
  const complete = period !== null;
  let label = composite(pieces, xs, ys, period);
  onProgress?.(0.95);

  // 4. Même disposition pour toutes les canettes (calage sur le code-barres).
  let anchored = false;
  if (complete) {
    const start = barcodeStart(label);
    if (start !== null) {
      label = roll(label, start);
      anchored = true;
    }
  }
  onProgress?.(1);
  return { blob: await jpeg(label), width: label.width, height: label.height, complete, anchored };
}
