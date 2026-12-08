import { createCan, setPhotos } from "@/lib/db";
import { CanFieldsSchema, ExtractionSchema } from "@/lib/schema";
import { commitDraft } from "@/lib/storage";
import { z } from "zod";

export const runtime = "nodejs";

const Body = z.object({
  draftId: z.string(),
  fields: CanFieldsSchema,
  ai: ExtractionSchema.nullable(),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) {
    return Response.json({ error: "Fiche invalide", details: z.treeifyError(parsed.error) }, { status: 400 });
  }
  const { draftId, fields, ai } = parsed.data;
  const id = createCan(fields, [], ai);
  setPhotos(id, commitDraft(draftId, id));
  return Response.json({ id });
}
