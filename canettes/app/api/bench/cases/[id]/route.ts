import { z } from "zod";
import { deleteBenchCase, getBenchCase, updateBenchCase } from "@/lib/bench";
import { removeBenchMedia } from "@/lib/storage";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const c = getBenchCase(Number((await ctx.params).id));
  return c ? Response.json(c) : Response.json({ error: "Introuvable" }, { status: 404 });
}

const Patch = z.object({
  reference: z.record(z.string(), z.unknown()).optional(),
  overrides: z.record(z.string(), z.record(z.string(), z.boolean())).optional(),
  verified: z.boolean().optional(),
  note: z.string().nullable().optional(),
});

export async function PATCH(req: Request, ctx: Ctx) {
  const id = Number((await ctx.params).id);
  if (!getBenchCase(id)) return Response.json({ error: "Introuvable" }, { status: 404 });
  const body = Patch.safeParse(await req.json());
  if (!body.success) return Response.json({ error: "Données invalides" }, { status: 400 });
  updateBenchCase(id, body.data);
  return Response.json(getBenchCase(id));
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const id = Number((await ctx.params).id);
  deleteBenchCase(id);
  removeBenchMedia(id);
  return Response.json({ ok: true });
}
