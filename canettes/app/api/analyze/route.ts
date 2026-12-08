import { findSimilar, vocabulary } from "@/lib/db";
import { ExtractionError, runModel } from "@/lib/extract";
import { baseModel } from "@/lib/models";
import { mediaUrl, saveDraft } from "@/lib/storage";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_PHOTOS = 8;

export async function POST(req: Request) {
  const form = await req.formData();
  const fulls = form.getAll("photo").filter((f): f is File => f instanceof File);
  const thumbs = form.getAll("thumb").filter((f): f is File => f instanceof File);
  const barcode = String(form.get("barcode") ?? "").replace(/\D/g, "") || null;

  if (!fulls.length) return Response.json({ error: "Aucune photo reçue." }, { status: 400 });
  if (fulls.length > MAX_PHOTOS)
    return Response.json({ error: `${MAX_PHOTOS} photos maximum par canette.` }, { status: 400 });

  const images = await Promise.all(
    fulls.map(async (f, i) => ({
      full: Buffer.from(await f.arrayBuffer()),
      thumb: Buffer.from(await (thumbs[i] ?? f).arrayBuffer()),
    })),
  );
  const { draftId, photos } = saveDraft(images);
  const photoUrls = photos.map((p) => ({ file: mediaUrl(p.file), thumb: mediaUrl(p.thumb) }));

  try {
    const { extraction } = await runModel(
      baseModel(),
      images.map((img) => ({ base64: img.full.toString("base64"), mediaType: "image/jpeg" as const })),
      vocabulary(),
      barcode,
    );
    if (barcode) extraction.code_barres = barcode;
    const similar = findSimilar(extraction).map((s) => ({ ...s, thumb: mediaUrl(s.thumb) }));
    return Response.json({ draftId, photos: photoUrls, extraction, similar });
  } catch (err) {
    // On garde les photos : la fiche pourra être remplie à la main.
    const message = err instanceof ExtractionError ? err.message : "Erreur inattendue pendant l'analyse.";
    if (!(err instanceof ExtractionError)) console.error(err);
    return Response.json({ draftId, photos: photoUrls, extraction: null, similar: [], error: message });
  }
}
