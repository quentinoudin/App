import { allCansForExport } from "@/lib/db";
import { buildWorkbook } from "@/lib/excel";
import { getSetting } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const buf = await buildWorkbook(allCansForExport(), getSetting("PUBLIC_URL"));
  const date = new Date().toISOString().slice(0, 10);
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="collection-canettes-${date}.xlsx"`,
    },
  });
}
