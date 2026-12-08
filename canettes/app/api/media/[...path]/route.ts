import fs from "node:fs/promises";
import { resolveMedia } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET(_req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const rel = (await ctx.params).path.join("/");
  const abs = resolveMedia(rel);
  if (!abs || !abs.endsWith(".jpg")) return new Response("Introuvable", { status: 404 });
  try {
    const data = await fs.readFile(abs);
    const immutable = rel.startsWith("cans/");
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": immutable ? "private, max-age=86400" : "no-store",
      },
    });
  } catch {
    return new Response("Introuvable", { status: 404 });
  }
}
