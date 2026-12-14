import { describe, expect, it } from "vitest";
import { Gray, activeSpan, estimateShift, findPeriod, median } from "@/lib/unwrap";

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
