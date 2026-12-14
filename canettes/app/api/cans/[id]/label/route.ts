import { getCan, setLabel } from "@/lib/db";
import { mediaUrl, removeLabelFiles, saveLabel } from "@/lib/storage";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

const MAX_BYTES = 15 * 1024 * 1024;

async function canId(ctx: Ctx) {
  const id = Number((await ctx.params).id);
  return Number.isInteger(id) && getCan(id) ? id : null;
}

/** Enregistre (ou remplace) l'habillage déroulé : formulaire avec un fichier JPEG « label ». */
export async function PUT(req: Request, ctx: Ctx) {
  const id = await canId(ctx);
  if (!id) return Response.json({ error: "Introuvable" }, { status: 404 });
  const file = (await req.formData()).get("label");
  if (!(file instanceof File)) return Response.json({ error: "Aucune image reçue" }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: "Image trop lourde" }, { status: 400 });
  const buf = Buffer.from(await file.arrayBuffer());
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return Response.json({ error: "L'image doit être un JPEG" }, { status: 400 });
  const rel = saveLabel(id, buf);
  setLabel(id, rel);
  return Response.json({ label: mediaUrl(rel) });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const id = await canId(ctx);
  if (!id) return Response.json({ error: "Introuvable" }, { status: 404 });
  removeLabelFiles(id);
  setLabel(id, null);
  return Response.json({ ok: true });
}
