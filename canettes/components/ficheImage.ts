import { FIELD_LABELS, type CanFields } from "@/lib/schema";

/** Valeur lisible d'un champ, ou null s'il est vide. */
function show(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "boolean") return v ? "Oui" : "Non";
  if (Array.isArray(v)) return v.length ? v.join(", ") : null;
  return String(v);
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement | null>((ok) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => ok(null);
    i.src = src;
  });
}

/** Fiche complète en une image : titre, habillage (ou photo), tous les champs remplis. */
export async function ficheImage(title: string, fields: CanFields, picture: string | null): Promise<File> {
  const W = 1200, pad = 56;
  const rows = (Object.keys(FIELD_LABELS) as (keyof CanFields)[])
    .map((k) => [FIELD_LABELS[k], show(fields[k])] as const)
    .filter((r): r is readonly [string, string] => r[1] !== null);
  const img = picture ? await loadImage(picture) : null;
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;

  // mise en page des lignes (retour à la ligne des valeurs longues)
  ctx.font = "30px system-ui, sans-serif";
  const valX = pad + 360, valW = W - valX - pad;
  const wrap = (t: string) => {
    const out: string[] = [];
    for (const para of t.split("\n")) {
      let line = "";
      for (const w of para.split(" ")) {
        const test = line ? `${line} ${w}` : w;
        if (ctx.measureText(test).width > valW && line) { out.push(line); line = w; } else line = test;
      }
      out.push(line);
    }
    return out;
  };
  const laid = rows.map(([k, v]) => ({ k, lines: wrap(v) }));
  const imgH = img ? Math.round((img.height * (W - 2 * pad)) / img.width) : 0;
  const H = pad + 70 + 30 + (img ? imgH + 40 : 0) + laid.reduce((s, r) => s + r.lines.length * 40 + 16, 0) + pad;
  c.width = W; c.height = H;

  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#b5121b"; ctx.fillRect(0, 0, W, 14);
  let y = pad + 50;
  ctx.fillStyle = "#111"; ctx.font = "bold 48px system-ui, sans-serif";
  ctx.fillText(title, pad, y, W - 2 * pad);
  y += 50;
  if (img) { ctx.drawImage(img, pad, y, W - 2 * pad, imgH); y += imgH + 40; }
  for (const r of laid) {
    ctx.fillStyle = "#777"; ctx.font = "28px system-ui, sans-serif";
    ctx.fillText(r.k, pad, y + 30);
    ctx.fillStyle = "#111"; ctx.font = "30px system-ui, sans-serif";
    r.lines.forEach((l, i) => ctx.fillText(l, valX, y + 30 + i * 40));
    y += r.lines.length * 40 + 16;
    ctx.fillStyle = "#eee"; ctx.fillRect(pad, y - 8, W - 2 * pad, 2);
  }
  const blob = await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), "image/jpeg", 0.92));
  return new File([blob], "fiche.jpg", { type: "image/jpeg" });
}
