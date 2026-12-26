import fs from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { getCan, getLabel, setLabel } from "@/lib/db";
import { enqueueLabel, labelDir, videoPath } from "@/lib/habillage";
import { MEDIA_DIR } from "@/lib/storage";
import path from "node:path";

export const runtime = "nodejs";

const MAX_BYTES = 600 * 1024 * 1024;

type Ctx = { params: Promise<{ id: string }> };

async function canId(ctx: Ctx) {
  const id = Number((await ctx.params).id);
  return Number.isInteger(id) && getCan(id) ? id : null;
}

/** État du traitement (interrogé régulièrement par la page). */
export async function GET(_req: Request, ctx: Ctx) {
  const id = await canId(ctx);
  if (!id) return Response.json({ error: "Introuvable" }, { status: 404 });
  return Response.json(getLabel(id));
}

/** Envoi de la vidéo (corps brut de la requête), puis traitement en arrière-plan. */
export async function POST(req: Request, ctx: Ctx) {
  const id = await canId(ctx);
  if (!id) return Response.json({ error: "Introuvable" }, { status: 404 });
  const fmt = getCan(id)?.fields.format;
  if (fmt === "Bouteille alu" || fmt === "Autre")
    return Response.json(
      { error: `Habillage impossible pour le format « ${fmt} » : le déroulé ne fonctionne que sur une canette (cylindre droit en alu imprimé). Pour un verre, une bouteille ou un objet de collection, ajoutez simplement des photos. Si c'est bien une canette, corrigez le champ « Format » de la fiche.` },
      { status: 422 },
    );
  const st = getLabel(id).status;
  if (st === "queued" || st === "processing") return Response.json({ error: "Un traitement est déjà en cours." }, { status: 409 });
  if (!req.body) return Response.json({ error: "Vidéo manquante" }, { status: 400 });
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_BYTES) return Response.json({ error: "Vidéo trop lourde (600 Mo maximum)." }, { status: 413 });

  fs.mkdirSync(labelDir(id), { recursive: true });
  const dest = videoPath(id);
  let size = 0;
  try {
    const body = Readable.fromWeb(req.body as import("node:stream/web").ReadableStream);
    body.on("data", (c: Buffer) => {
      size += c.length;
      if (size > MAX_BYTES) body.destroy(new Error("trop lourd"));
    });
    await pipeline(body, fs.createWriteStream(dest));
  } catch {
    fs.rmSync(dest, { force: true });
    return Response.json({ error: size > MAX_BYTES ? "Vidéo trop lourde (600 Mo maximum)." : "Envoi interrompu." }, { status: 400 });
  }
  if (size < 10_000) {
    fs.rmSync(dest, { force: true });
    return Response.json({ error: "Vidéo vide ou illisible." }, { status: 400 });
  }
  enqueueLabel(id);
  return Response.json(getLabel(id));
}

/** Supprime l'habillage. */
export async function DELETE(_req: Request, ctx: Ctx) {
  const id = await canId(ctx);
  if (!id) return Response.json({ error: "Introuvable" }, { status: 404 });
  const st = getLabel(id);
  if (st.status === "queued" || st.status === "processing") return Response.json({ error: "Traitement en cours." }, { status: 409 });
  if (st.file) fs.rmSync(path.join(MEDIA_DIR, st.file), { force: true });
  setLabel(id, { status: "none", progress: 0, step: null, error: null, file: null, width: null, height: null });
  return Response.json(getLabel(id));
}

/** Validation de l'habillage : la canette 3D est alors créée. */
export async function PATCH(_req: Request, ctx: Ctx) {
  const id = await canId(ctx);
  if (!id) return Response.json({ error: "Introuvable" }, { status: 404 });
  if (getLabel(id).status !== "review") return Response.json({ error: "Rien à valider." }, { status: 409 });
  setLabel(id, { status: "done", error: null });
  return Response.json(getLabel(id));
}
