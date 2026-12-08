import { deleteCan, getCan, incrementQuantity, updateCan } from "@/lib/db";
import { CanFieldsSchema } from "@/lib/schema";
import { removeCanMedia, removeDraft } from "@/lib/storage";
import { z } from "zod";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

async function canId(ctx: Ctx) {
  const id = Number((await ctx.params).id);
  return Number.isInteger(id) && getCan(id) ? id : null;
}

export async function GET(_req: Request, ctx: Ctx) {
  const id = await canId(ctx);
  return id ? Response.json(getCan(id)) : Response.json({ error: "Introuvable" }, { status: 404 });
}

export async function PUT(req: Request, ctx: Ctx) {
  const id = await canId(ctx);
  if (!id) return Response.json({ error: "Introuvable" }, { status: 404 });
  const parsed = z.object({ fields: CanFieldsSchema }).safeParse(await req.json());
  if (!parsed.success) return Response.json({ error: "Fiche invalide" }, { status: 400 });
  updateCan(id, parsed.data.fields);
  return Response.json({ ok: true });
}

/** "+1 exemplaire" : la canette analysée est un doublon d'une canette existante. */
export async function PATCH(req: Request, ctx: Ctx) {
  const id = await canId(ctx);
  if (!id) return Response.json({ error: "Introuvable" }, { status: 404 });
  const body = z.object({ action: z.literal("increment"), draftId: z.string().optional() }).safeParse(await req.json());
  if (!body.success) return Response.json({ error: "Action inconnue" }, { status: 400 });
  const quantite = incrementQuantity(id);
  if (body.data.draftId) removeDraft(body.data.draftId);
  return Response.json({ quantite });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const id = await canId(ctx);
  if (!id) return Response.json({ error: "Introuvable" }, { status: 404 });
  deleteCan(id);
  removeCanMedia(id);
  return Response.json({ ok: true });
}
