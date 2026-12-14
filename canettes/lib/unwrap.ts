/**
 * Calculs de l'habillage déroulé (sans dépendance au navigateur, donc testables).
 *
 * Principe : la canette tourne devant la caméra. La bande verticale au centre de la canette
 * montre l'étiquette presque sans déformation. On mesure de combien l'étiquette s'est décalée
 * entre deux images, on recopie la bande correspondante, et on recolle les bandes bout à bout.
 *
 * Les images en niveaux de gris sont des Float32Array rangées ligne par ligne (index = y * largeur + x).
 */

export type Gray = { data: Float32Array; width: number; height: number };

/** Intervalle [début, fin] où les valeurs dépassent `frac` × le maximum (après lissage). */
export function activeSpan(values: ArrayLike<number>, frac = 0.25): [number, number] | null {
  const n = values.length;
  if (n === 0) return null;
  const smooth = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    let c = 0;
    for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) {
      s += values[j];
      c++;
    }
    smooth[i] = s / c;
  }
  let max = 0;
  for (const v of smooth) max = Math.max(max, v);
  if (max <= 0) return null;
  const threshold = max * frac;
  let start = -1;
  let end = -1;
  for (let i = 0; i < n; i++) {
    if (smooth[i] >= threshold) {
      if (start < 0) start = i;
      end = i;
    }
  }
  return start < 0 ? null : [start, end];
}

/** Écart-type, image par image, de chaque colonne et de chaque ligne : ce qui bouge est la canette. */
export function temporalStd(frames: Gray[], region?: { x0: number; x1: number; y0: number; y1: number }) {
  const { width, height } = frames[0];
  const x0 = region?.x0 ?? 0;
  const x1 = region?.x1 ?? width - 1;
  const y0 = region?.y0 ?? 0;
  const y1 = region?.y1 ?? height - 1;
  const cols = new Float64Array(width);
  const rows = new Float64Array(height);
  const n = frames.length;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = y * width + x;
      let s = 0;
      let s2 = 0;
      for (const f of frames) {
        const v = f.data[i];
        s += v;
        s2 += v * v;
      }
      const std = Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2));
      cols[x] += std;
      rows[y] += std;
    }
  }
  return { cols, rows };
}

/**
 * Décalage horizontal (en pixels, au dixième près) de `cur` par rapport à `prev`,
 * mesuré dans la bande [x0, x1] × [y0, y1] : cur(x) ≈ prev(x - d).
 * d < 0 : l'étiquette défile vers la gauche.
 */
export function estimateShift(
  prev: Gray,
  cur: Gray,
  band: { x0: number; x1: number; y0: number; y1: number },
  maxShift: number,
): { shift: number; error: number } {
  const { width } = prev;
  const errors: number[] = [];
  const ystep = Math.max(1, Math.floor((band.y1 - band.y0) / 120));
  for (let d = -maxShift; d <= maxShift; d++) {
    let sum = 0;
    let count = 0;
    for (let y = band.y0; y <= band.y1; y += ystep) {
      const row = y * width;
      for (let x = band.x0; x <= band.x1; x++) {
        const xs = x - d;
        if (xs < 0 || xs >= width) continue;
        sum += Math.abs(cur.data[row + x] - prev.data[row + xs]);
        count++;
      }
    }
    errors.push(count ? sum / count : Infinity);
  }
  let best = 0;
  for (let i = 1; i < errors.length; i++) if (errors[i] < errors[best]) best = i;
  // Affinage au dixième de pixel (parabole passant par les trois meilleurs points).
  let offset = 0;
  if (best > 0 && best < errors.length - 1) {
    const [a, b, c] = [errors[best - 1], errors[best], errors[best + 1]];
    const denom = a - 2 * b + c;
    if (denom > 0) offset = Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom));
  }
  return { shift: best - maxShift + offset, error: errors[best] };
}

/** Corrélation (−1 à 1) entre deux blocs de colonnes de l'étiquette. */
function ncc(img: Gray, a: number, b: number, win: number): number {
  const { data, width, height } = img;
  let sa = 0;
  let sb = 0;
  let saa = 0;
  let sbb = 0;
  let sab = 0;
  let n = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < win; x++) {
      const va = data[y * width + a + x];
      const vb = data[y * width + b + x];
      sa += va;
      sb += vb;
      saa += va * va;
      sbb += vb * vb;
      sab += va * vb;
      n++;
    }
  }
  const cov = sab / n - (sa / n) * (sb / n);
  const va = saa / n - (sa / n) ** 2;
  const vb = sbb / n - (sb / n) ** 2;
  return va > 1e-6 && vb > 1e-6 ? cov / Math.sqrt(va * vb) : 0;
}

/**
 * Longueur d'un tour complet : l'endroit où l'étiquette recommence à l'identique.
 * Cherchée entre `minP` et `maxP` pixels ; renvoie null si l'étiquette ne fait pas un tour.
 */
export function findPeriod(pano: Gray, minP: number, maxP: number, win: number): { period: number; score: number } | null {
  let best: { period: number; score: number } | null = null;
  const last = Math.min(maxP, pano.width - win);
  for (let p = Math.max(1, Math.round(minP)); p <= last; p++) {
    const score = ncc(pano, 0, p, win);
    if (!best || score > best.score) best = { period: p, score };
  }
  return best;
}

export function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Repère le code-barres dans l'habillage (gris, de préférence ~160 px de haut).
 * Un code-barres = beaucoup de contours serrés dans une seule direction (barres verticales
 * ou horizontales), ce qui le distingue du texte et des dessins.
 * L'habillage fait le tour de la canette : on cherche aussi « à cheval » sur les deux bords.
 * Renvoie le centre horizontal (en pixels) et un indice de confiance (> 2.5 : fiable).
 */
export function findBarcode(img: Gray): { x: number; confidence: number } | null {
  const { data, width, height } = img;
  if (width < 20 || height < 20) return null;
  const B = 4; // taille des blocs
  const bw = Math.floor(width / B);
  const bh = Math.floor(height / B);
  const ex = new Float32Array(bw * bh);
  const ey = new Float32Array(bw * bh);
  const T = 30; // contraste minimum d'un contour
  const at = (x: number, y: number) => data[y * width + (x % width)];
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      let cx = 0;
      let cy = 0;
      for (let y = by * B; y < by * B + B && y + 1 < height; y++) {
        for (let x = bx * B; x < bx * B + B; x++) {
          const v = at(x, y);
          if (Math.abs(at(x + 1, y) - v) > T) cx++;
          if (Math.abs(at(x, y + 1) - v) > T) cy++;
        }
      }
      ex[by * bw + bx] = cx;
      ey[by * bw + bx] = cy;
    }
  }
  // Fenêtres de la taille d'un code-barres (couché ou debout).
  const shapes = [
    { w: Math.max(2, Math.round((height * 0.1) / B)), h: Math.max(3, Math.round((height * 0.2) / B)) },
    { w: Math.max(3, Math.round((height * 0.2) / B)), h: Math.max(2, Math.round((height * 0.1) / B)) },
  ];
  let best: { x: number; score: number } | null = null;
  const scores: number[] = [];
  for (const s of shapes) {
    for (let bx = 0; bx < bw; bx++) {
      for (let by = 0; by + s.h <= bh; by += 1) {
        let sx = 0;
        let sy = 0;
        for (let j = 0; j < s.h; j++) {
          for (let i = 0; i < s.w; i++) {
            const k = (by + j) * bw + ((bx + i) % bw);
            sx += ex[k];
            sy += ey[k];
          }
        }
        // Dense ET orienté : on pénalise les contours dans l'autre direction (texte).
        const score = Math.max(0, Math.max(sx, sy) - 1.5 * Math.min(sx, sy)) / (s.w * s.h);
        scores.push(score);
        if (!best || score > best.score) best = { x: ((bx + s.w / 2) * B) % width, score };
      }
    }
  }
  if (!best || best.score <= 0) return null;
  const sorted = scores.sort((a, b) => a - b);
  const typical = sorted[Math.floor(sorted.length * 0.9)] || 1e-6;
  return { x: best.x, confidence: best.score / Math.max(typical, 0.05) };
}
