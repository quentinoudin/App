import { modelInfos } from "@/lib/models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ mock: process.env.AI_MOCK === "1", models: modelInfos() });
}
