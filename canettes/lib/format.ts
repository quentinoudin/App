export const pct = (x: number) => `${Math.round(x * 100)} %`;

export function usd(x: number): string {
  if (x === 0) return "0 $";
  if (x < 0.01) return `${x.toFixed(4).replace(".", ",")} $`;
  if (x < 10) return `${x.toFixed(2).replace(".", ",")} $`;
  return `${Math.round(x)} $`;
}

export const seconds = (ms: number) => `${(ms / 1000).toFixed(1).replace(".", ",")} s`;

export function display(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Oui" : "Non";
  if (Array.isArray(v)) return v.length ? v.join(", ") : "—";
  return String(v);
}

/** Taille de la collection utilisée pour extrapoler les coûts. */
export const COLLECTION_SIZE = 5000;
