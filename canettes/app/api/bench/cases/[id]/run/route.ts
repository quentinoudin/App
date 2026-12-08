import { z } from "zod";
import { getBenchCase, saveRun } from "@/lib/bench";
import { vocabulary } from "@/lib/db";
import { ExtractionError, runModel } from "@/lib/extract";
import { getModel, isAvailable } from "@/lib/models";
import { readMedia } from "@/lib/storage";

export const runtime = "nodejs";
export const maxDuration = 180;

/** Lance un modèle sur les photos d'un test et enregistre le résultat. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = Number((await ctx.params).id);
  const c = getBenchCase(id);
  if (!c) return Response.json({ error: "Test introuvable" }, { status: 404 });
  const body = z.object({ model: z.string() }).safeParse(await req.json());
  const model = body.success ? getModel(body.data.model) : undefined;
  if (!model) return Response.json({ error: "Modèle inconnu" }, { status: 400 });
  if (!isAvailable(model)) return Response.json({ error: "Clé API manquante pour ce modèle" }, { status: 400 });

  const images = c.photos.map((p) => ({ base64: readMedia(p.file).toString("base64"), mediaType: "image/jpeg" as const }));
  const start = Date.now();
  try {
    const r = await runModel(model, images, vocabulary(), c.barcode);
    if (c.barcode) r.extraction.code_barres = c.barcode;
    saveRun(id, model.id, {
      ok: true,
      error: null,
      extraction: r.extraction,
      input_tokens: r.inputTokens,
      output_tokens: r.outputTokens,
      cost_usd: r.costUsd,
      duration_ms: r.durationMs,
    });
  } catch (err) {
    if (!(err instanceof ExtractionError)) console.error(err);
    saveRun(id, model.id, {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      extraction: null,
      input_tokens: 0,
      output_tokens: 0,
      cost_usd: 0,
      duration_ms: Date.now() - start,
    });
  }
  return Response.json(getBenchCase(id));
}
