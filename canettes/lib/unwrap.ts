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

/* ------------------------------------------------------------------ */
/* Habillage à partir de photos prises autour de la canette            */
/* ------------------------------------------------------------------ */

/**
 * Repère la canette debout dans une photo : ses deux bords verticaux (longs traits verticaux
 * continus) et la hauteur où ils sont visibles. Renvoie null si aucune canette n'est trouvée
 * (photo du dessus, du dessous, floue…).
 */
export function detectCan(img: Gray): { left: number; right: number; top: number; bottom: number } | null {
  const { data, width, height } = img;
  const T = 18;
  // Pour chaque colonne : plus longue suite (avec petits trous) de contours verticaux.
  const runs: { len: number; start: number; end: number }[] = [];
  for (let x = 1; x < width - 1; x++) {
    let best = { len: 0, start: 0, end: 0 };
    let start = -1;
    let gap = 0;
    let len = 0;
    for (let y = 0; y < height; y++) {
      const i = y * width + x;
      const g = Math.max(Math.abs(data[i + 1] - data[i - 1]), 0);
      if (g > T) {
        if (start < 0) start = y;
        len += 1 + gap;
        gap = 0;
        if (len > best.len) best = { len, start, end: y };
      } else if (start >= 0) {
        gap++;
        if (gap > height * 0.03) {
          start = -1;
          len = 0;
          gap = 0;
        }
      }
    }
    runs[x] = best;
  }
  const minLen = height * 0.3;
  const candidates: number[] = [];
  for (let x = 2; x < width - 2; x++) {
    const r = runs[x];
    if (r && r.len >= minLen && r.len >= (runs[x - 1]?.len ?? 0) && r.len >= (runs[x + 1]?.len ?? 0)) candidates.push(x);
  }
  if (candidates.length < 2) return null;
  // Les deux bords les plus éloignés, mais la canette doit rester à peu près centrée.
  let best: { left: number; right: number; score: number } | null = null;
  for (const l of candidates) {
    for (const r of candidates) {
      const w = r - l;
      if (w < width * 0.2) continue;
      const center = (l + r) / 2;
      if (center < width * 0.2 || center > width * 0.8) continue;
      const overlap =
        Math.min(runs[l].end, runs[r].end) - Math.max(runs[l].start, runs[r].start);
      if (overlap < minLen) continue;
      const score = w * Math.min(runs[l].len, runs[r].len);
      if (!best || score > best.score) best = { left: l, right: r, score };
    }
  }
  if (!best) return null;
  const top = Math.max(runs[best.left].start, runs[best.right].start);
  const bottom = Math.min(runs[best.left].end, runs[best.right].end);
  const trim = Math.round((bottom - top) * 0.03);
  return { left: best.left, right: best.right, top: top + trim, bottom: bottom - trim };
}

/**
 * Où placer le morceau `b` par rapport au morceau `a` pour que leurs parties communes coïncident :
 * b(x, y) ≈ a(x + dx, y + dy). Recherche exhaustive (images petites) avec un recouvrement minimum.
 */
export function alignPieces(
  a: Gray,
  b: Gray,
  opts: { minOverlap: number; maxDy: number; dxRange?: [number, number]; dyRange?: [number, number] },
): { dx: number; dy: number; score: number } {
  const [dxMin, dxMax] = opts.dxRange ?? [-(b.width - opts.minOverlap), a.width - opts.minOverlap];
  const [dyMin, dyMax] = opts.dyRange ?? [-opts.maxDy, opts.maxDy];
  let best = { dx: 0, dy: 0, score: -1 };
  for (let dy = dyMin; dy <= dyMax; dy++) {
    for (let dx = dxMin; dx <= dxMax; dx++) {
      const x0 = Math.max(0, dx);
      const x1 = Math.min(a.width, dx + b.width);
      const y0 = Math.max(0, dy);
      const y1 = Math.min(a.height, dy + b.height);
      if (x1 - x0 < opts.minOverlap || y1 - y0 < a.height * 0.6) continue;
      let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, n = 0;
      for (let y = y0; y < y1; y++) {
        const ra = y * a.width;
        const rb = (y - dy) * b.width - dx;
        for (let x = x0; x < x1; x++) {
          const va = a.data[ra + x];
          const vb = b.data[rb + x];
          sa += va; sb += vb; saa += va * va; sbb += vb * vb; sab += va * vb; n++;
        }
      }
      const cov = sab / n - (sa / n) * (sb / n);
      const v = (saa / n - (sa / n) ** 2) * (sbb / n - (sb / n) ** 2);
      const score = v > 1e-6 ? cov / Math.sqrt(v) : 0;
      if (score > best.score) best = { dx, dy, score };
    }
  }
  return best;
}
