import { describe, expect, it } from "vitest";
import { Gray, activeSpan, alignPieces, detectCan, estimateShift, findBarcode, findPeriod, median } from "@/lib/unwrap";

/** Étiquette factice : motif qui ne se répète pas, périodique de période `period`. */
function texture(x: number, y: number, period: number) {
  const u = (2 * Math.PI * x) / period;
  return 128 + 50 * Math.sin(3 * u + y * 0.21) + 40 * Math.cos(7 * u - y * 0.13) + 20 * Math.sin(11 * u + 1.3);
}

function image(width: number, height: number, f: (x: number, y: number) => number): Gray {
  const data = new Float32Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data[y * width + x] = f(x, y);
  return { data, width, height };
}

describe("habillage déroulé", () => {
  it("trouve la zone qui bouge", () => {
    const values = [0, 0, 1, 0, 30, 40, 38, 42, 35, 1, 0, 0];
    expect(activeSpan(values, 0.3)).toEqual([3, 9]);
    expect(activeSpan([0, 0, 0])).toBeNull();
  });

  it("mesure le défilement de l'étiquette, au dixième de pixel près", () => {
    const prev = image(120, 40, (x, y) => texture(x, y, 400));
    for (const d of [-6.4, -2, 0, 3.5]) {
      const cur = image(120, 40, (x, y) => texture(x - d, y, 400));
      const { shift } = estimateShift(prev, cur, { x0: 40, x1: 80, y0: 0, y1: 39 }, 10);
      expect(Math.abs(shift - d)).toBeLessThan(0.35);
    }
  });

  it("retrouve la longueur d'un tour complet", () => {
    const pano = image(700, 32, (x, y) => texture(x, y, 523));
    const found = findPeriod(pano, 400, 650, 60);
    expect(found?.period).toBe(523);
    expect(found!.score).toBeGreaterThan(0.95);
  });

  it("calcule la médiane", () => {
    expect(median([3, -1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBe(0);
  });
});

describe("repérage du code-barres", () => {
  // Habillage factice : texte (contours dans les deux directions) + code-barres à barres horizontales.
  function label(barcodeX: number, width = 600, height = 160) {
    return image(width, height, (x, y) => {
      const dx = (x - barcodeX + width) % width;
      if (dx < 16 && y > 100 && y < 140) return (Math.floor(y * 0.9) * 7919) % 3 === 0 ? 20 : 235; // barres
      const textish = (Math.floor(x / 3) * 31 + Math.floor(y / 3) * 17) % 7 === 0 && y < 90;
      return textish ? 230 : 200;
    });
  }

  it("le trouve où qu'il soit, même à cheval sur les bords", () => {
    for (const bx of [40, 300, 592]) {
      const found = findBarcode(label(bx));
      expect(found).not.toBeNull();
      const center = (bx + 8) % 600;
      const dist = Math.min(Math.abs(found!.x - center), 600 - Math.abs(found!.x - center));
      expect(dist).toBeLessThan(14);
      expect(found!.confidence).toBeGreaterThan(2.5);
    }
  });

  it("ne trouve rien de fiable sans code-barres", () => {
    const plain = image(600, 160, (x, y) => ((Math.floor(x / 3) * 31 + Math.floor(y / 3) * 17) % 7 === 0 ? 230 : 200));
    const found = findBarcode(plain);
    expect(!found || found.confidence < 2.5).toBe(true);
  });
});

describe("habillage à partir de photos", () => {
  it("repère la canette debout dans une photo", () => {
    // Fond uni, canette texturée entre x=60 et x=140, y=30 à 170.
    const photo = image(200, 200, (x, y) =>
      x >= 60 && x <= 140 && y >= 30 && y <= 170 ? 60 + 40 * Math.sin(x * 0.7 + y * 0.3) : 210,
    );
    const can = detectCan(photo);
    expect(can).not.toBeNull();
    expect(Math.abs(can!.left - 60)).toBeLessThan(4);
    expect(Math.abs(can!.right - 140)).toBeLessThan(4);
    expect(can!.top).toBeGreaterThanOrEqual(28);
    expect(can!.bottom).toBeLessThanOrEqual(172);
  });

  it("ne voit pas de canette dans une photo vide", () => {
    expect(detectCan(image(200, 200, () => 200))).toBeNull();
  });

  it("recolle deux morceaux qui se recouvrent", () => {
    const full = (x: number, y: number) => texture(x, y, 500);
    const a = image(120, 40, (x, y) => full(x, y));
    const b = image(120, 40, (x, y) => full(x + 70, y + 2));
    const m = alignPieces(a, b, { minOverlap: 20, maxDy: 4 });
    expect(m.dx).toBe(70);
    expect(m.dy).toBe(2);
    expect(m.score).toBeGreaterThan(0.95);
  });
});
