import { createBenchCase, setBenchPhotos } from "@/lib/bench";
import { saveBenchImages } from "@/lib/storage";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const form = await req.formData();
  const fulls = form.getAll("photo").filter((f): f is File => f instanceof File);
  const thumbs = form.getAll("thumb").filter((f): f is File => f instanceof File);
  const barcode = String(form.get("barcode") ?? "").replace(/\D/g, "") || null;
  if (!fulls.length) return Response.json({ error: "Aucune photo reçue." }, { status: 400 });
  if (fulls.length > 8) return Response.json({ error: "8 photos maximum." }, { status: 400 });

  const images = await Promise.all(
    fulls.map(async (f, i) => ({
      full: Buffer.from(await f.arrayBuffer()),
      thumb: Buffer.from(await (thumbs[i] ?? f).arrayBuffer()),
    })),
  );
  const id = createBenchCase([], barcode);
  setBenchPhotos(id, saveBenchImages(id, images));
  return Response.json({ id });
}
