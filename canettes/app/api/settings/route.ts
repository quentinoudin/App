import { z } from "zod";
import { SETTINGS, SettingName, saveSettings, settingsState } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(settingsState());
}

const names = SETTINGS.map((s) => s.name) as [SettingName, ...SettingName[]];
const Body = z.object({ values: z.partialRecord(z.enum(names), z.string().max(500)) });

export async function POST(req: Request) {
  // Formulaire envoyé sans JavaScript : on enregistre puis on revient sur la page.
  if (!req.headers.get("content-type")?.includes("application/json")) {
    const form = await req.formData();
    const values: Record<string, string> = {};
    for (const [k, v] of form) if (typeof v === "string" && v.trim()) values[k] = v.trim();
    const parsed = Body.safeParse({ values });
    if (!parsed.success) return Response.json({ error: "Réglages invalides (clé trop longue ?)" }, { status: 400 });
    saveSettings(parsed.data.values);
    return new Response(null, { status: 303, headers: { Location: "/reglages?ok=1" } });
  }
  const body = Body.safeParse(await req.json());
  if (!body.success) return Response.json({ error: "Réglages invalides (clé trop longue ?)" }, { status: 400 });
  try {
    saveSettings(body.data.values);
  } catch (e) {
    return Response.json({ error: `Écriture du fichier de réglages impossible : ${(e as Error).message}` }, { status: 500 });
  }
  return Response.json(settingsState());
}
