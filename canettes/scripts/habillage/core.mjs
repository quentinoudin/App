/**
 * Habillage déroulé d'une canette à partir d'une vidéo (canette posée sur un
 * plateau tournant, téléphone fixe).
 *
 * Principe :
 *  1. on repère les bords de la canette au cours du temps. La canette est
 *     rarement au centre du plateau : elle « ondule » à l'écran. On ajuste
 *     donc une sinusoïde (période = un tour) sur les bords, en haut et en bas
 *     de la canette, ce qui donne aussi l'inclinaison et la perspective ;
 *  2. on mesure de combien l'étiquette défile d'une image à l'autre, en
 *     comparant une bande verticale autour de l'axe ;
 *  3. on mesure la longueur d'un tour complet, ce qui donne aussi le
 *     grossissement dû à la perspective (téléphone proche) ;
 *  4. chaque colonne de l'étiquette est la moyenne des images où elle passe
 *     devant l'axe ;
 *  5. deux passes de recalage image par image (horizontal, haut, bas) contre
 *     ce premier résultat suppriment les lettres « doublées » ;
 *  6. on coupe les rebords, on commence au code-barres et on renforce un peu
 *     la netteté.
 *
 * Fichier en JavaScript pur (sans dépendance) : il tourne dans un processus
 * Node séparé, lancé par le serveur, pour ne pas bloquer l'appli.
 */

// ---------------------------------------------------------------- outils

export function median(arr) {
  const a = Float64Array.from(arr).filter((v) => Number.isFinite(v)).sort();
  if (!a.length) return NaN;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

export function percentile(arr, p, stride = 1) {
  const s = [];
  for (let i = 0; i < arr.length; i += stride) if (Number.isFinite(arr[i])) s.push(arr[i]);
  s.sort((a, b) => a - b);
  if (!s.length) return NaN;
  return s[Math.min(s.length - 1, Math.max(0, Math.round((p / 100) * (s.length - 1))))];
}

export function medianFilter(x, k) {
  const p = k >> 1, n = x.length, out = new Float64Array(n), w = [];
  for (let i = 0; i < n; i++) {
    w.length = 0;
    for (let j = i - p; j <= i + p; j++) w.push(x[Math.min(n - 1, Math.max(0, j))]);
    out[i] = median(w);
  }
  return out;
}

/** Résout A x = b (A : n×n, tableau de lignes) par élimination de Gauss. */
export function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c] || 1e-12;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / d;
      if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / (r[i] || 1e-12));
}

/**
 * Ajustement robuste y(t) ≈ a + b·sin ωt + c·cos ωt + d·sin 2ωt + e·cos 2ωt + f·t/n
 * (les NaN sont ignorés). Renvoie la courbe, l'erreur moyenne et la part de points gardés.
 */
export function fitSin(y, w) {
  const n = y.length;
  const basis = (t) => [1, Math.sin(w * t), Math.cos(w * t), Math.sin(2 * w * t), Math.cos(2 * w * t), t / n];
  const B = Array.from({ length: n }, (_, t) => basis(t));
  let mask = Array.from(y, (v) => Number.isFinite(v));
  let coef = [median(y), 0, 0, 0, 0, 0];
  for (let it = 0; it < 6; it++) {
    const A = Array.from({ length: 6 }, () => new Array(6).fill(0)), b = new Array(6).fill(0);
    let cnt = 0;
    for (let t = 0; t < n; t++) {
      if (!mask[t]) continue;
      cnt++;
      const r = B[t];
      for (let i = 0; i < 6; i++) { b[i] += r[i] * y[t]; for (let j = 0; j < 6; j++) A[i][j] += r[i] * r[j]; }
    }
    if (cnt < 8) break;
    for (let i = 0; i < 6; i++) A[i][i] += 1e-6;
    coef = solve(A, b);
    const res = Array.from(y, (v, t) => (Number.isFinite(v) ? Math.abs(v - B[t].reduce((s, x, i) => s + x * coef[i], 0)) : NaN));
    const s = 1.5 * median(res.filter((_, t) => mask[t])) + 1;
    mask = res.map((r) => Number.isFinite(r) && r < 2.5 * s);
  }
  const curve = Float64Array.from(B, (r) => r.reduce((s, x, i) => s + x * coef[i], 0));
  let err = 0, k = 0;
  for (let t = 0; t < n; t++) if (mask[t]) { err += Math.abs(y[t] - curve[t]); k++; }
  return { curve, err: k ? err / k : 1e9, inliers: k / n };
}

function ncc(a, b) {
  let ma = 0, mb = 0;
  for (let i = 0; i < a.length; i++) { ma += a[i]; mb += b[i]; }
  ma /= a.length; mb /= b.length;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < a.length; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; saa += x * x; sbb += y * y; }
  return sab / Math.sqrt(saa * sbb + 1e-9);
}

function subpixelMin(errs, k) {
  if (k <= 0 || k >= errs.length - 1) return 0;
  const a = errs[k - 1], b = errs[k], c = errs[k + 1], den = a - 2 * b + c;
  return den > 0 ? (0.5 * (a - c)) / den : 0;
}

/** nombre décimal à la française */
const fr = (x) => x.toFixed(2).replace(".", ",");

export class UnwrapError extends Error {}

// ---------------------------------------------------------------- géométrie

/**
 * Modèle de la canette dans l'image i : axe (deux points, en haut et en bas),
 * rayon apparent à ces deux hauteurs, haut et bas de l'étiquette, perspective.
 */
function makeGeometry(W, H, track) {
  const { YA, YB, cA, cB, RA, RB, top, bot, Hl } = track;
  const margin = (3 * H) / 1280;
  const g = {
    K: 1e4, Rmag: track.Rsil,
    Sx: null,
    top: Float64Array.from(top), bot: Float64Array.from(bot),
    /** colonnes x (Float64Array, par ligne puis par s) et lignes y pour l'image i */
    coords(i, svals, rows) {
      const ns = svals.length, nr = rows.length;
      const xs = new Float64Array(nr * ns), ys = new Float64Array(nr);
      const K = g.K, k1 = Math.sqrt(K * K - 1);
      const q = svals.map((s) => { const th = s / g.Rmag; return (k1 * Math.sin(th)) / (K - Math.cos(th)); });
      const t0 = g.top[i] + margin, span = g.bot[i] - g.top[i] - 2 * margin;
      for (let r = 0; r < nr; r++) {
        const y = t0 + (rows[r] / (Hl - 1)) * span;
        ys[r] = y;
        const a = (y - YA) / (YB - YA);
        const c = cA[i] + a * (cB[i] - cA[i]), R = RA[i] + a * (RB[i] - RA[i]);
        for (let j = 0; j < ns; j++) xs[r * ns + j] = c + R * q[j];
      }
      return { xs, ys };
    },
  };
  return g;
}

/** Échantillonne l'image (RGB) aux points (xs, ys) ; out : Float32Array nr*ns*3 (ou gris si gray). */
function sample(frame, W, H, xs, ys, ns, gray, out) {
  const nr = ys.length;
  for (let r = 0; r < nr; r++) {
    let y = ys[r]; if (y < 0) y = 0; if (y > H - 1.001) y = H - 1.001;
    const y0 = y | 0, ty = y - y0;
    const row0 = y0 * W * 3, row1 = row0 + W * 3;
    for (let j = 0; j < ns; j++) {
      let x = xs[r * ns + j]; if (x < 0) x = 0; if (x > W - 1.001) x = W - 1.001;
      const x0 = x | 0, tx = x - x0;
      const p00 = row0 + x0 * 3, p10 = p00 + 3, p01 = row1 + x0 * 3, p11 = p01 + 3;
      const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
      if (gray) {
        out[r * ns + j] =
          (w00 * (frame[p00] + frame[p00 + 1] + frame[p00 + 2]) + w10 * (frame[p10] + frame[p10 + 1] + frame[p10 + 2]) +
            w01 * (frame[p01] + frame[p01 + 1] + frame[p01 + 2]) + w11 * (frame[p11] + frame[p11 + 1] + frame[p11 + 2])) / 3;
      } else {
        const o = (r * ns + j) * 3;
        for (let c = 0; c < 3; c++)
          out[o + c] = w00 * frame[p00 + c] + w10 * frame[p10 + c] + w01 * frame[p01 + c] + w11 * frame[p11 + c];
      }
    }
  }
  return out;
}

const range = (a, b, step = 1) => { const o = []; for (let v = a; v <= b + 1e-9; v += step) o.push(v); return o; };

// ---------------------------------------------------------------- étapes

/** Passe 0 : couleur moyenne par bloc, pour situer la canette et trouver son haut et son bas. */
export function makeBlockCollector(W, H) {
  const bx = Math.max(8, Math.round(W / 45)), nb = Math.ceil(W / bx);
  const rs = 2, nrs = Math.ceil(H / rs);
  const blocks = [];
  const acc = new Float32Array(nb * 3), cnt = new Float32Array(nb);
  return {
    bx, nb, rs, nrs, blocks,
    add(frame) {
      const bl = new Uint8Array(nrs * nb * 3);
      for (let yr = 0; yr < nrs; yr++) {
        acc.fill(0); cnt.fill(0);
        for (let y = yr * rs; y < Math.min(H, yr * rs + rs); y++) {
          const o = y * W * 3;
          for (let x = 0; x < W; x++) {
            const b = (x / bx) | 0;
            acc[b * 3] += frame[o + x * 3]; acc[b * 3 + 1] += frame[o + x * 3 + 1]; acc[b * 3 + 2] += frame[o + x * 3 + 2];
            cnt[b]++;
          }
        }
        for (let b = 0; b < nb; b++) for (let c = 0; c < 3; c++) bl[(yr * nb + b) * 3 + c] = acc[b * 3 + c] / cnt[b];
      }
      blocks.push(bl);
    },
  };
}

/** Étendue verticale approximative de la canette : les lignes où l'image change (l'étiquette défile). */
export function roughExtent(bc, H) {
  const { blocks, nb, nrs, rs } = bc, n = blocks.length, lag = 4;
  const rowAct = new Float64Array(nrs);
  for (let t = lag; t < n; t += 2) {
    const X = blocks[t], Y = blocks[t - lag];
    for (let yr = 0; yr < nrs; yr++) {
      const vals = [];
      for (let b = 0; b < nb; b++) {
        const o = (yr * nb + b) * 3;
        vals.push(Math.abs(X[o] - Y[o]) + Math.abs(X[o + 1] - Y[o + 1]) + Math.abs(X[o + 2] - Y[o + 2]));
      }
      vals.sort((p, q) => q - p);
      // moyenne des blocs les plus actifs de la ligne (la canette n'occupe qu'une partie de la largeur)
      const k = Math.max(2, Math.round(nb / 6));
      let s = 0; for (let i = 0; i < k; i++) s += vals[i];
      rowAct[yr] += s / k;
    }
  }
  const sm = Array.from(rowAct, (_, i) => { let v = 0, k = 0; for (let j = i - 5; j <= i + 5; j++) if (j >= 0 && j < nrs) { v += rowAct[j]; k++; } return v / k; });
  const thr = 0.3 * percentile(sm, 90);
  let y0 = 0, y1 = nrs - 1;
  while (y0 < nrs - 1 && sm[y0] < thr) y0++;
  while (y1 > 0 && sm[y1] < thr) y1--;
  const top = y0 * rs, bot = y1 * rs;
  if (bot - top < 0.25 * H) throw new UnwrapError(`Objet introuvable : aucune zone de l'image ne bouge assez (zone mobile de ${Math.round((100 * (bot - top)) / H)} % de la hauteur, il en faut au moins 25 %). Causes possibles : la canette ne tourne pas, elle est trop petite dans l'image (trop loin), ou le téléphone a bougé à sa place. Solution : rapprochez le téléphone (canette ≈ moitié de la hauteur de l'image) et posez-le, immobile.`);
  return { top, bot };
}

/** Passe 1 : profils de couleur de deux bandes horizontales prises dans la canette. */
export function makeCollector(W, H, ext) {
  const h = ext.bot - ext.top, at = (f) => Math.round(ext.top + f * h);
  const yA0 = at(0.2), yA1 = at(0.34), yB0 = at(0.64), yB1 = at(0.78);
  const bandA = [], bandB = [];
  function band(frame, y0, y1) {
    const out = new Float32Array(W * 3); let cnt = 0;
    for (let y = y0; y < y1; y += 3) {
      cnt++;
      const o = y * W * 3;
      for (let i = 0; i < W * 3; i++) out[i] += frame[o + i];
    }
    for (let i = 0; i < out.length; i++) out[i] /= cnt;
    return out;
  }
  return {
    yA0, yA1, yB0, yB1, bandA, bandB,
    add(frame) { bandA.push(band(frame, yA0, yA1)); bandB.push(band(frame, yB0, yB1)); },
  };
}

function fitEdges(bands, W) {
  const n = bands.length;
  const G = new Float32Array(n * W);
  for (let t = 0; t < n; t++) {
    const X = bands[t];
    for (let x = 1; x < W - 1; x++) {
      let s = 0;
      for (let c = 0; c < 3; c++) s += Math.abs(X[(x + 1) * 3 + c] - X[(x - 1) * 3 + c]);
      G[t * W + x] = s;
    }
  }
  // Zone de la canette : là où l'image change (l'étiquette défile), le décor est fixe.
  const act = new Float32Array(n * W), lag = 4;
  for (let t = lag; t < n; t++) {
    const X = bands[t], Y = bands[t - lag];
    for (let x = 0; x < W; x++)
      act[t * W + x] = Math.abs(X[x * 3] - Y[x * 3]) + Math.abs(X[x * 3 + 1] - Y[x * 3 + 1]) + Math.abs(X[x * 3 + 2] - Y[x * 3 + 2]);
  }
  for (let x = 0; x < W; x++) for (let t = 0; t < lag; t++) act[t * W + x] = act[lag * W + x];
  const win = 10, row = new Float64Array(W);
  const thr = 0.25 * (percentile(act, 95, 7) || 1);
  const L = new Float64Array(n).fill(NaN), R = new Float64Array(n).fill(NaN);
  const delta = Math.round(0.04 * W);
  for (let t = 0; t < n; t++) {
    row.fill(0);
    const a = Math.max(0, t - win), b = Math.min(n - 1, t + win);
    for (let s = a; s <= b; s++) for (let x = 0; x < W; x++) row[x] += act[s * W + x];
    for (let x = 0; x < W; x++) row[x] /= b - a + 1;
    // lissage horizontal
    const sm = new Float64Array(W);
    for (let x = 0; x < W; x++) { let v = 0, k = 0; for (let d = -4; d <= 4; d++) if (x + d >= 0 && x + d < W) { v += row[x + d]; k++; } sm[x] = v / k; }
    let l0 = -1, r0 = -1;
    for (let x = 0; x < W; x++) if (sm[x] > thr) { l0 = x; break; }
    for (let x = W - 1; x >= 0; x--) if (sm[x] > thr) { r0 = x; break; }
    if (l0 < 0 || r0 - l0 < 0.15 * W) continue;
    // bord exact : le contour net le plus à l'extérieur près de la limite trouvée
    // (une bande blanche de l'étiquette peut contraster plus que le vrai bord)
    const la = Math.max(1, l0 - delta), lb = Math.min(W - 2, l0 + delta);
    let ml = 0; for (let x = la; x <= lb; x++) ml = Math.max(ml, G[t * W + x]);
    let bl = l0; for (let x = la; x <= lb; x++) if (G[t * W + x] >= 0.5 * ml) { bl = x; break; }
    const ra = Math.max(1, r0 - delta), rb = Math.min(W - 2, r0 + delta);
    let mr = 0; for (let x = ra; x <= rb; x++) mr = Math.max(mr, G[t * W + x]);
    let br = r0; for (let x = rb; x >= ra; x--) if (G[t * W + x] >= 0.5 * mr) { br = x; break; }
    L[t] = bl; R[t] = br;
  }
  let best = null;
  const Tmax = Math.max(120, Math.round(1.5 * n));
  const step = Math.max(1, Math.round((Tmax - 60) / 220));
  for (let T = 60; T <= Tmax; T += step) {
    const w = (2 * Math.PI) / T, fl = fitSin(L, w), fr = fitSin(R, w);
    const sc = fl.err + fr.err - 20 * (fl.inliers + fr.inliers);
    if (!best || sc < best.sc) best = { sc, T, L: fl.curve, R: fr.curve, inl: Math.min(fl.inliers, fr.inliers) };
  }
  return best;
}

export function analyseTrack(col, bc, ext, W, H, n) {
  const A = fitEdges(col.bandA, W), B = fitEdges(col.bandB, W);
  const YA = (col.yA0 + col.yA1) / 2, YB = (col.yB0 + col.yB1) / 2;
  const cA = new Float64Array(n), cB = new Float64Array(n), RA = new Float64Array(n), RB = new Float64Array(n);
  for (let t = 0; t < n; t++) {
    cA[t] = (A.L[t] + A.R[t]) / 2; cB[t] = (B.L[t] + B.R[t]) / 2;
    RA[t] = (A.R[t] - A.L[t]) / 2; RB[t] = (B.R[t] - B.L[t]) / 2;
  }
  const Rsil = median([...RA, ...RB]);
  const rA = median(Array.from(RA)), rB = median(Array.from(RB)), taper = Math.abs(rA - rB) / Math.max(rA, rB);
  if (taper > 0.36)
    throw new UnwrapError(`Ce n'est pas une canette : la largeur de l'objet change de ${Math.round(100 * taper)} % entre le haut et le bas (une canette est un cylindre droit, moins de 30 %). Le déroulé ne fonctionne que sur les canettes ; pour une bouteille, un verre ou un objet de collection, ajoutez simplement des photos.`);
  if (process.env.UNWRAP_DEBUG) console.error("shape", JSON.stringify({ rA: Math.round(rA), rB: Math.round(rB), taper: +taper.toFixed(3), inlA: +A.inl.toFixed(2), inlB: +B.inl.toFixed(2), W }));
  if (!(Rsil > 0.1 * W && Rsil < 0.49 * W) || A.inl < 0.5 || B.inl < 0.5)
    throw new UnwrapError(`Bords de la canette non détectés : largeur trouvée ${Math.round((200 * Rsil) / W)} % de l'image (attendu entre 20 et 98 %), bords fiables ${Math.round(100 * Math.min(A.inl, B.inl))} % du temps (il faut 50 %). Causes possibles : l'objet ne tourne pas, objet transparent ou très brillant (verre, miroir), fond de la même couleur que la canette, ou canette coupée par le bord de l'image. Solution : fond uni contrastant, éclairage doux sans reflet, canette entière et centrée.`);

  // haut et bas de l'étiquette : couleur saturée, sinon plus fort changement vertical
  const { bx, nb, rs, nrs, blocks } = bc;
  const eh = ext.bot - ext.top;
  const topS = new Float64Array(n).fill(NaN), botS = new Float64Array(n).fill(NaN);
  const topG = new Float64Array(n), botG = new Float64Array(n);
  for (let t = 0; t < n; t++) {
    const c = cA[t], half = 0.055 * W;
    const b0 = Math.max(0, Math.floor((c - half) / bx)), b1 = Math.min(nb - 1, Math.floor((c + half) / bx));
    const sat = new Float64Array(nrs), rgb = new Float64Array(nrs * 3);
    for (let yr = 0; yr < nrs; yr++) {
      let s = 0;
      for (let b = b0; b <= b1; b++) {
        const o = (yr * nb + b) * 3, r = blocks[t][o], g = blocks[t][o + 1], bb = blocks[t][o + 2];
        s += Math.max(r, g, bb) - Math.min(r, g, bb);
        rgb[yr * 3] += r; rgb[yr * 3 + 1] += g; rgb[yr * 3 + 2] += bb;
      }
      sat[yr] = s / (b1 - b0 + 1);
    }
    const sm = (i) => { let s = 0, k = 0; for (let j = i - 2; j <= i + 2; j++) if (j >= 0 && j < nrs) { s += sat[j]; k++; } return s / k; };
    // fenêtres de recherche autour de l'étendue approximative
    const ta = Math.max(0, Math.round((ext.top - 0.12 * eh) / rs)), tb = Math.min(nrs - 1, Math.round((ext.top + 0.15 * eh) / rs));
    const ba = Math.max(0, Math.round((ext.bot - 0.15 * eh) / rs)), bb = Math.min(nrs - 2, Math.round((ext.bot + 0.12 * eh) / rs));
    for (let yr = ta; yr <= tb; yr++) if (sm(yr) > 60) { topS[t] = yr * rs; break; }
    for (let yr = bb; yr >= ba; yr--) if (sm(yr) > 60) { botS[t] = yr * rs; break; }
    const dy = (yr) => Math.abs(rgb[(yr + 1) * 3] - rgb[yr * 3]) + Math.abs(rgb[(yr + 1) * 3 + 1] - rgb[yr * 3 + 1]) + Math.abs(rgb[(yr + 1) * 3 + 2] - rgb[yr * 3 + 2]);
    let bt = ta, bv = -1; for (let yr = ta; yr <= tb; yr++) { const v = dy(yr); if (v > bv) { bv = v; bt = yr; } }
    let bb2 = bb, bv2 = -1; for (let yr = ba; yr <= bb; yr++) { const v = dy(yr); if (v > bv2) { bv2 = v; bb2 = yr; } }
    topG[t] = bt * rs; botG[t] = bb2 * rs;
  }
  const okFrac = (a) => a.filter(Number.isFinite).length / n;
  const w = (2 * Math.PI) / A.T;
  const top = fitSin(okFrac(topS) > 0.5 ? topS : topG, w).curve;
  const bot = fitSin(okFrac(botS) > 0.5 ? botS : botG, w).curve;
  const Hl = Math.round(median(Array.from(bot, (b, i) => b - top[i])) - (6 * H) / 1280);
  if (!(Hl > 0.5 * eh))
    throw new UnwrapError(`Haut et bas de l'impression non trouvés : hauteur imprimée mesurée ${Math.round((100 * Hl) / eh)} % de la hauteur de l'objet (il faut plus de 50 %). Causes possibles : le haut ou le bas de la canette sort de l'image, objet non imprimé (verre, alu nu), ou forme non cylindrique. Solution : cadrez la canette entière, du couvercle au fond, avec un peu de marge.`);
  return { YA, YB, cA, cB, RA, RB, top, bot, Hl, Rsil, T: A.T };
}

/** Passe 2 : défilement de l'étiquette entre deux images consécutives. */
export function makeShiftEstimator(W, H, track) {
  const geo = makeGeometry(W, H, track);
  const R = track.Rsil, Hl = track.Hl;
  const hb = Math.max(20, Math.round(0.15 * R));
  const band = range(-hb, hb);
  const rows = range(Math.round(0.074 * Hl), Math.round(0.926 * Hl), Math.max(2, Math.round(Hl / 260)));
  const dmax = Math.max(8, Math.round(0.1 * R));
  const ns = band.length, nr = rows.length;
  const cur = new Float32Array(nr * ns);
  const S = [], centers = [];
  // décalage mesuré entre chaque image et la précédente (refs[0])
  const LMAX = 1, refs = [];
  let i = 0;
  const E = 4, csg = range(-E, E), crow = range(0, Hl - 1, 2);
  return {
    geo,
    add(frame) {
      if (refs.length) {
        const n = S.length;
        const L = 1;
        const base = S[n - L];
        const pred = n >= 2 ? S[n - 1] + (S[n - 1] - S[n - 2]) - base : S[n - 1] - base;
        const ref = refs[L - 1], c0 = Math.round(pred);
        const errs = [];
        for (let d = c0 - dmax; d <= c0 + dmax; d++) {
          const { xs, ys } = geo.coords(i, band.map((s) => s - d), rows);
          sample(frame, W, H, xs, ys, ns, true, cur);
          let e = 0; for (let k = 0; k < cur.length; k++) e += Math.abs(cur[k] - ref[k]);
          errs.push(e / cur.length);
        }
        let k = 0; for (let j = 1; j < errs.length; j++) if (errs[j] < errs[k]) k = j;
        S.push(base + (c0 - dmax + k) + subpixelMin(errs, k));
      } else S.push(0);
      const { xs, ys } = geo.coords(i, band, rows);
      const mine = new Float32Array(nr * ns);
      sample(frame, W, H, xs, ys, ns, true, mine);
      refs.unshift(mine);
      if (refs.length > LMAX) refs.pop();
      // bande autour de l'axe (pour mesurer la longueur d'un tour)
      const c = geo.coords(i, csg, crow);
      centers.push(sample(frame, W, H, c.xs, c.ys, csg.length, true, new Float32Array(crow.length * csg.length)));
      i++;
    },
    finish() {
      // Un plateau tournant garde une vitesse régulière : un ralentissement ou une
      // accélération brutale est une erreur de mesure (reflets fixes sur les parties
      // argentées, zones unies). On remplace ces vitesses par la vitesse locale typique.
      const v = S.map((x, k) => (k ? x - S[k - 1] : 0));
      const vs = medianFilter(v, 15); // vitesse lissée sur une demi-seconde
      const vg = median(Array.from(vs).filter((x) => Math.abs(x) > 0.3)); // vitesse du plateau
      const good = Array.from(vs, (x) => Number.isFinite(vg) && x * Math.sign(vg) > 0.6 * Math.abs(vg) && x * Math.sign(vg) < 1.6 * Math.abs(vg));
      let g0 = good.indexOf(true), g1 = good.lastIndexOf(true);
      if (g0 < 0) { g0 = 0; g1 = -1; }
      // entre le premier et le dernier passage à vitesse normale, le plateau ne
      // s'arrête pas : les vitesses aberrantes sont remplacées par celle du plateau
      const Sx = new Float64Array(S.length);
      for (let k = 1; k < S.length; k++) Sx[k] = Sx[k - 1] + (k > g0 && k < g1 && !good[k] ? vg : v[k]);
      if (process.env.UNWRAP_DEBUG) console.error("track", JSON.stringify({ R: Math.round(R), Hl, T: Math.round(track.T), S: Array.from(Sx).filter((_, k) => k % 30 === 0).map(Math.round) }));
      const total = Sx[Sx.length - 1];
      if (Math.abs(total) < 0.5 * R) throw new UnwrapError(`La canette ne tourne presque pas : rotation mesurée ${fr(Math.abs(total) / (2 * Math.PI * R))} tour. Causes possibles : plateau tournant à l'arrêt, objet sans motif imprimé (verre transparent, alu nu) que le suivi ne peut pas accrocher, ou vidéo floue. Solution : vérifiez que le plateau tourne et filmez au moins un tour et quart.`);
      return { Sx, centers: { E, rows: crow.length, data: centers } };
    },
  };
}

/** Longueur d'un tour (en pixels d'étiquette) à partir de la colonne centrale de chaque image. */
/**
 * Rapport hauteur imprimée / tour complet, mesuré sur une canette 33 cl.
 * Toutes les canettes d'un même format sont fabriquées pareil : la longueur du
 * tour est donc forcée dans une fenêtre étroite autour de Hl / RATIO.
 */
export const LABEL_RATIO = 0.79;

export function findTurn(Sx, centers, Hl, Rsil, ratio = null) {
  // la canette peut tourner dans un sens ou dans l'autre : on part du minimum
  const { E, rows: nr, data } = centers, ns = 2 * E + 1;
  let mn = Infinity, mx = -Infinity;
  for (const v of Sx) { if (v < mn) mn = v; if (v > mx) mx = v; }
  const Wp = Math.floor(mx - mn) + 2 * E + 2;
  const acc = new Float32Array(nr * Wp), ws = new Float32Array(Wp);
  for (let i = 0; i < Sx.length; i++) {
    for (let j = 0; j < ns; j++) {
      const k = Sx[i] - mn + E + (j - E), k0 = Math.floor(k), t = k - k0, w = (1 - Math.abs(j - E) / (E + 1)) ** 2;
      for (const [kk, ww] of [[k0, (1 - t) * w], [k0 + 1, t * w]]) {
        if (kk < 0 || kk >= Wp) continue;
        ws[kk] += ww;
        for (let r = 0; r < nr; r++) acc[r * Wp + kk] += data[i][r * ns + j] * ww;
      }
    }
  }
  for (let x = 0; x < Wp; x++) for (let r = 0; r < nr; r++) acc[r * Wp + x] /= Math.max(ws[x], 1e-6);
  // vertical : tolère un léger décalage en hauteur entre deux tours
  { const hv = 2, col = new Float32Array(nr);
    for (let x = 0; x < Wp; x++) {
      for (let r = 0; r < nr; r++) col[r] = acc[r * Wp + x];
      for (let r = 0; r < nr; r++) { let v = 0, k = 0; for (let d = -hv; d <= hv; d++) if (r + d >= 0 && r + d < nr) { v += col[r + d]; k++; } acc[r * Wp + x] = v / k; }
    } }
  // colonnes réellement couvertes
  let x0 = 0, x1 = Wp - 1;
  // seuil relatif à la couverture typique (pas au maximum : quand le plateau
  // démarre ou s'arrête, beaucoup d'images s'empilent au même endroit)
  const wref = median(Array.from(ws).filter((w) => w > 0));
  while (x0 < Wp && ws[x0] < 0.2 * wref) x0++;
  while (x1 > 0 && ws[x1] < 0.2 * wref) x1--;
  const total = x1 - x0;
  const circ0 = 2 * Math.PI * Rsil;
  // format connu : tour forcé autour de Hl / ratio ; sinon, d'après la largeur de la canette
  const expected = ratio ? Hl / ratio : circ0;
  const tol = ratio ? 0.12 : 0.35;
  const lo = Math.round(Math.max(0.85 * circ0, (1 - tol) * expected)), hiMax = Math.round(Math.min(1.35 * circ0, (1 + tol) * expected));
  if (hiMax <= lo && ratio) return findTurn(Sx, centers, Hl, Rsil, null); // format de la fiche incohérent : on l'ignore
  if (hiMax <= lo) throw new UnwrapError(`Proportions incompatibles avec le format indiqué sur la fiche : la hauteur imprimée mesurée donnerait un tour de ${Math.round(expected)} px, alors que la largeur de l'objet donne ${Math.round(circ0)} px. Causes possibles : le champ « Format » / « Volume » de la fiche est faux, ou ce n'est pas une canette (verre, bouteille). Solution : corrigez le format sur la fiche ou videz-le, puis relancez.`);
  if (total < lo + 10) throw new UnwrapError(`Tour incomplet : la vidéo montre ${fr(total / expected)} tour de l'objet, il en faut au moins ${fr(lo / expected + 0.02)}. Causes possibles : ce n'est pas une canette (bouteille, verre, boîte : le déroulé ne marche que sur les canettes, ajoutez plutôt des photos), vidéo arrêtée trop tôt, ou format de la fiche faux. Solution pour une canette : filmez un tour et quart complet et vérifiez le champ « Format ».`);
  const r0 = Math.round(0.04 * nr), r1 = Math.round(0.96 * nr);
  const colBlock = (x, win) => { const o = new Float32Array((r1 - r0) * win); let i = 0; for (let r = r0; r < r1; r++) for (let k = 0; k < win; k++) o[i++] = acc[r * Wp + x + k]; return o; };
  // Pour plusieurs positions de départ, meilleure longueur de tour ; on garde la médiane des mesures fiables.
  let found = [], best = { score: -2, P: 0 };
  for (const win of [60, 30, 12]) {
    found = [];
    for (let a0 = x0; a0 + lo + win <= x1; a0 += 15) {
      const A = colBlock(a0, win);
      let bP = { s: -2, P: 0 };
      for (let P = lo; P <= hiMax && a0 + P + win <= x1; P++) {
        const sc = ncc(A, colBlock(a0 + P, win));
        if (sc > bP.s) bP = { s: sc, P };
      }
      if (bP.s > best.score) best = { score: bP.s, P: bP.P };
      if (bP.s >= 0.6) found.push(bP.P);
    }
    if (found.length) break;
  }
  if (found.length) best = { score: 1, P: Math.round(median(found)) };
  if (process.env.UNWRAP_DEBUG) console.error("turn", JSON.stringify({ best, found, total, circ0 }));
  if (best.score < 0.4) throw new UnwrapError(`Raccord du tour impossible : la fin du tour ne ressemble pas assez au début (ressemblance ${Math.round(100 * Math.max(0, best.score))} %, il faut 40 %). Causes possibles : la canette a glissé ou n'est pas au centre du plateau, reflets qui changent pendant la rotation, ou vidéo floue. Solution : canette bien centrée, lumière fixe et diffuse, téléphone posé.`);
  return best.P;
}

/** Accumulateur : chaque image ajoute les colonnes proches de l'axe, repliées sur un tour. */
export function makeAccumulator(W, H, geo, Hl, P, A) {
  // On n'utilise qu'un seul tour, pris au milieu de la vidéo : superposer deux tours
  // qui ne se recalent pas parfaitement donnerait des lettres doublées.
  const n = geo.Sx.length, need = P + 2 * A + 2;
  let i0 = 0, i1 = n - 1, bestC = Infinity;
  for (let a = 0, b = 0; a < n; a++) {
    if (b < a) b = a;
    while (b < n - 1 && Math.abs(geo.Sx[b] - geo.Sx[a]) < need) b++;
    if (Math.abs(geo.Sx[b] - geo.Sx[a]) < need) break;
    const c = Math.abs((a + b) / 2 - (n - 1) / 2);
    if (c < bestC) { bestC = c; i0 = a; i1 = b; }
  }
  const acc = new Float32Array(Hl * P * 3), ws = new Float32Array(P);
  const sg = range(-A, A), ns = sg.length, rows = range(0, Hl - 1);
  const wts = sg.map((s) => (1 - Math.abs(s) / (A + 1)) ** 2);
  const buf = new Float32Array(Hl * ns * 3);
  let i = 0;
  return {
    add(frame) {
      if (i < i0 || i > i1) { i++; return; }
      const { xs, ys } = geo.coords(i, sg, rows);
      sample(frame, W, H, xs, ys, ns, false, buf);
      for (let j = 0; j < ns; j++) {
        const k = geo.Sx[i] + sg[j], k0 = Math.floor(k), t = k - k0;
        for (const [kk0, ww] of [[k0, (1 - t) * wts[j]], [k0 + 1, t * wts[j]]]) {
          const kk = ((kk0 % P) + P) % P;
          ws[kk] += ww;
          for (let r = 0; r < Hl; r++) {
            const o = (r * P + kk) * 3, b = (r * ns + j) * 3;
            acc[o] += buf[b] * ww; acc[o + 1] += buf[b + 1] * ww; acc[o + 2] += buf[b + 2] * ww;
          }
        }
      }
      i++;
    },
    result() {
      const out = new Float32Array(Hl * P * 3);
      for (let r = 0; r < Hl; r++) for (let x = 0; x < P; x++) {
        const w = Math.max(ws[x], 1e-6), o = (r * P + x) * 3;
        out[o] = acc[o] / w; out[o + 1] = acc[o + 1] / w; out[o + 2] = acc[o + 2] / w;
      }
      return out;
    },
  };
}

/** Recalage d'une image contre l'étiquette de référence : décalage horizontal, haut et bas. */
export function makeRefiner(W, H, geo, Hl, P, ref, fine) {
  const g = new Float32Array(Hl * P);
  for (let k = 0; k < Hl * P; k++) g[k] = (ref[k * 3] + ref[k * 3 + 1] + ref[k * 3 + 2]) / 3;
  const sg = range(-10, 10), ns = sg.length;
  const rows = range(Math.round(0.055 * Hl), Math.round(0.945 * Hl), Math.max(3, Math.round(Hl / 330)));
  const nr = rows.length, buf = new Float32Array(nr * ns);
  const sc = H / 1280;
  // niveau 0 : large, 1 : moyen, 2 : fin
  const lvl = fine === true ? 2 : fine === false ? 1 : 0;
  const dks = [range(-12, 12, 2), range(-4, 4, 1), range(-2, 2, 0.5)][lvl];
  const dvs = [range(-6, 6, 3), range(-6, 6, 2), range(-3, 3, 1)][lvl].map((v) => v * sc);
  const corr = [];
  let i = 0;
  function err(frame, dk) {
    const { xs, ys } = geo.coords(i, sg, rows);
    sample(frame, W, H, xs, ys, ns, true, buf);
    let e = 0;
    for (let j = 0; j < ns; j++) {
      const kc = ((Math.round(geo.Sx[i] + sg[j] + dk) % P) + P) % P;
      for (let r = 0; r < nr; r++) e += Math.abs(buf[r * ns + j] - g[rows[r] * P + kc]);
    }
    return e;
  }
  return {
    add(frame) {
      const t0 = geo.top[i], b0 = geo.bot[i];
      let best = { e: Infinity, dk: 0 };
      for (const dk of dks) { const e = err(frame, dk); if (e < best.e) best = { e, dk }; }
      let bv = { e: Infinity, dt: 0, db: 0 };
      for (const dt of dvs) for (const db of dvs) {
        geo.top[i] = t0 + dt; geo.bot[i] = b0 + db;
        const e = err(frame, best.dk);
        if (e < bv.e) bv = { e, dt, db };
      }
      geo.top[i] = t0; geo.bot[i] = b0;
      corr.push([best.dk, bv.dt, bv.db]);
      i++;
    },
    apply() {
      const k = lvl === 2 ? 7 : 9;
      const f = [0, 1, 2].map((c) => medianFilter(corr.map((v) => v[c]), k));
      for (let j = 0; j < corr.length; j++) { geo.Sx[j] += f[0][j]; geo.top[j] += f[1][j]; geo.bot[j] += f[2][j]; }
    },
  };
}

/** Coupe les rebords, commence au code-barres, renforce la netteté. */
export function finish(pano, Hl, P) {
  // Rebords (alu, décor) : pour chaque colonne, première et dernière ligne imprimée
  // (couleur saturée). On coupe au niveau où 85 % des colonnes sont déjà imprimées,
  // plus une petite marge : aucun liseré ne reste, même si le bord ondule un peu.
  const satAt = (r, x) => { const o = (r * P + x) * 3; return Math.max(pano[o], pano[o + 1], pano[o + 2]) - Math.min(pano[o], pano[o + 1], pano[o + 2]); };
  const lim = Math.round(0.12 * Hl), tops = [], bots = [];
  for (let x = 0; x < P; x += 2) {
    let tt = 0; while (tt < lim && satAt(tt, x) < 70) tt++;
    let bb = Hl - 1; while (bb > Hl - 1 - lim && satAt(bb, x) < 70) bb--;
    if (tt < lim) tops.push(tt);
    if (bb > Hl - 1 - lim) bots.push(bb);
  }
  const margin = Math.round(0.006 * Hl);
  let t = (tops.length > P / 8 ? percentile(tops, 85) : 0) + margin;
  let b = (bots.length > P / 8 ? percentile(bots, 15) : Hl - 1) - margin + 1;
  if (b - t < 0.7 * Hl) { t = 0; b = Hl; }
  const h = b - t;

  // code-barres : beaucoup de contours horizontaux, peu de contours verticaux
  const gray = (r, x) => { const o = ((r + t) * P + ((x % P) + P) % P) * 3; return (pano[o] + pano[o + 1] + pano[o + 2]) / 3; };
  const ex = Math.round(0.057 * P), ey = Math.round(0.24 * h);
  const colY = new Float64Array(P), colX = new Float64Array(P);
  let best = { s: -Infinity, x: 0 };
  for (let y0 = 0; y0 + ey < h; y0 += Math.max(4, Math.round(h / 100))) {
    colY.fill(0); colX.fill(0);
    for (let r = y0; r < y0 + ey; r++) for (let x = 0; x < P; x++) {
      if (Math.abs(gray(r + 1, x) - gray(r, x)) > 30) colY[x]++;
      if (Math.abs(gray(r, x + 1) - gray(r, x)) > 30) colX[x]++;
    }
    let sy = 0, sx = 0;
    for (let x = 0; x < ex; x++) { sy += colY[x]; sx += colX[x]; }
    for (let x = 0; x < P; x++) {
      const s = sy - 1.5 * sx;
      if (s > best.s) best = { s, x: x + ex / 2 };
      sy += colY[(x + ex) % P] - colY[x]; sx += colX[(x + ex) % P] - colX[x];
    }
  }
  // Coupe : dans la zone juste avant le code-barres, à l'endroit le plus « vide »
  // (aplat de couleur), pour ne jamais couper un bloc de texte en deux.
  const detail = new Float64Array(P);
  for (let r = 2; r < h - 2; r += 3) for (let x = 0; x < P; x++) {
    const g = gray(r, x);
    if (Math.abs(gray(r, x + 1) - g) > 25 || Math.abs(gray(r + 1, x) - g) > 25) detail[x]++;
  }
  const hw = Math.max(3, Math.round(0.012 * P));
  const bx = Math.round(best.x - ex / 2); // bord gauche du code-barres
  let cut = { c: Infinity, x: bx - Math.round(0.03 * P) };
  for (let d = Math.round(0.015 * P); d <= Math.round(0.45 * P); d++) {
    let sum = 0;
    for (let k = -hw; k <= hw; k++) sum += detail[(((bx - d + k) % P) + P) % P];
    const c = sum * (1 + (0.6 * d) / P);
    if (c < cut.c) cut = { c, x: bx - d };
  }
  const start = ((cut.x % P) + P) % P;

  const out = new Float32Array(h * P * 3);
  for (let r = 0; r < h; r++) for (let x = 0; x < P; x++) {
    const s = ((r + t) * P + (x + start) % P) * 3, d = (r * P + x) * 3;
    out[d] = pano[s]; out[d + 1] = pano[s + 1]; out[d + 2] = pano[s + 2];
  }
  // netteté : masque flou (flou par deux passes de boîte 3×3)
  const blur = boxBlur(boxBlur(out, P, h), P, h);
  const img = new Uint8Array(h * P * 3);
  for (let k = 0; k < img.length; k++) {
    const d = out[k] - blur[k];
    const v = Math.abs(d) > 2 ? out[k] + 0.7 * d : out[k];
    img[k] = v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
  }
  return { img, width: P, height: h };
}

function boxBlur(src, W, H) {
  const out = new Float32Array(src.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) {
    let s = 0, k = 0;
    for (let dy = -1; dy <= 1; dy++) {
      const yy = y + dy; if (yy < 0 || yy >= H) continue;
      for (let dx = -1; dx <= 1; dx++) { const xx = (x + dx + W) % W; s += src[(yy * W + xx) * 3 + c]; k++; }
    }
    out[(y * W + x) * 3 + c] = s / k;
  }
  return out;
}

export { makeGeometry, sample, range };
