import { describe, expect, it } from "vitest";
// @ts-expect-error module JavaScript sans types
import { fitSin, median, medianFilter, solve } from "../scripts/habillage/core.mjs";

describe("habillage : outils de calcul", () => {
  it("résout un système linéaire", () => {
    const x = solve([[2, 1], [1, 3]], [5, 10]);
    expect(x[0]).toBeCloseTo(1);
    expect(x[1]).toBeCloseTo(3);
  });

  it("calcule une médiane en ignorant les valeurs manquantes", () => {
    expect(median([5, NaN, 1, 3])).toBe(3);
    expect(Array.from(medianFilter([0, 0, 9, 0, 0], 3))).toEqual([0, 0, 0, 0, 0]);
  });

  it("retrouve une oscillation malgré des points aberrants", () => {
    const n = 300, w = (2 * Math.PI) / 120;
    const y = Array.from({ length: n }, (_, t) => 200 + 30 * Math.sin(w * t + 0.5));
    for (let t = 0; t < n; t += 17) y[t] += 150; // bords mal détectés
    const { curve, inliers } = fitSin(y, w);
    expect(inliers).toBeGreaterThan(0.85);
    for (let t = 1; t < n; t += 37) expect(Math.abs(curve[t] - (200 + 30 * Math.sin(w * t + 0.5)))).toBeLessThan(1);
  });
});
