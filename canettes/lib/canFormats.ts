/**
 * Formats standard des canettes vendues en France (dimensions du corps, en mm).
 * ratio = hauteur imprimée / tour complet, sert à couper l'habillage pile sur un tour.
 * Mesuré sur des vidéos réelles : 33 cl sleek (4 canettes) et 50 cl ; les autres sont estimés.
 */
export type CanFormat = { key: string; name: string; diameter: number; height: number; ratio: number };

export const CAN_FORMATS: CanFormat[] = [
  { key: "std330", name: "33 cl standard", diameter: 66, height: 115, ratio: 0.52 },
  { key: "sleek330", name: "33 cl sleek", diameter: 58, height: 146, ratio: 0.76 },
  { key: "slim250", name: "25 cl slim", diameter: 53, height: 134, ratio: 0.78 },
  { key: "mini150", name: "15 cl mini", diameter: 53, height: 92, ratio: 0.5 },
  { key: "std500", name: "50 cl", diameter: 66, height: 168, ratio: 0.68 },
];

/** Format d'après la fiche (format + volume) ; null si on ne sait pas. */
export function formatFor(format: string | null | undefined, volume: number | null | undefined): CanFormat | null {
  const by = (k: string) => CAN_FORMATS.find((f) => f.key === k)!;
  const v = volume ?? 0;
  if (format === "Grand format (450-500 ml)" || v >= 440) return by("std500");
  if (format === "Mini" || (v > 0 && v <= 200)) return by("mini150");
  if (format === "Slim / Sleek") return v > 0 && v <= 270 ? by("slim250") : by("sleek330");
  if (v > 0 && v <= 270) return by("slim250");
  if (format === "Standard") return by("std330");
  return null;
}

/** Format le plus proche des proportions d'un habillage (si la fiche ne dit rien). */
export function formatFromLabel(aspect: number): CanFormat {
  return CAN_FORMATS.reduce((a, b) => (Math.abs(b.ratio - aspect) < Math.abs(a.ratio - aspect) ? b : a));
}
