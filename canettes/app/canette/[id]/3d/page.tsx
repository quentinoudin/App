import Link from "next/link";
import { notFound } from "next/navigation";
import { Can3D } from "@/components/Can3D";
import { getCan } from "@/lib/db";
import { formatFor, formatFromLabel } from "@/lib/canFormats";
import { canTitle } from "@/lib/schema";
import { Share3D } from "@/components/Share3D";
import { mediaUrl } from "@/lib/storage";

export const dynamic = "force-dynamic";

export default async function Can3DPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const can = Number.isInteger(id) ? getCan(id) : null;
  if (!can) notFound();
  const { label } = can;
  return (
    <div className="page3d">
      <header className="topbar">
        <Link href={`/canette/${can.id}`} className="back" aria-label="Retour">
          ‹
        </Link>
        <h1>{canTitle(can.fields, can.id)}</h1>
      </header>
      {label.status === "done" && label.file && label.width && label.height ? (
        <>
          <Can3D
            labelUrl={mediaUrl(label.file)!}
            aspect={label.height / label.width}
            diameter={(formatFor(can.fields.format, can.fields.volume_ml) ?? formatFromLabel(label.height / label.width)).diameter}
          />
          <div className="share3d"><Share3D title={canTitle(can.fields, can.id)} /></div>
          <p className="hint3d">Glisser : tourner · Pincer : zoomer · Double-tap : rotation auto</p>
        </>
      ) : (
        <main className="page">
          <p className="muted">Pas encore d&apos;habillage pour cette canette : créez-le depuis sa fiche.</p>
        </main>
      )}
    </div>
  );
}
