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
  const body = Body.safeParse(await req.json());
  if (!body.success) return Response.json({ error: "Réglages invalides (clé trop longue ?)" }, { status: 400 });
  try {
    saveSettings(body.data.values);
  } catch (e) {
    return Response.json({ error: `Écriture du fichier de réglages impossible : ${(e as Error).message}` }, { status: 500 });
  }
  return Response.json(settingsState());
}
