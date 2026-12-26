import Link from "next/link";
import { notFound } from "next/navigation";
import { CanEditor } from "@/components/CanEditor";
import { getCan, vocabulary } from "@/lib/db";
import { canTitle } from "@/lib/schema";
import { mediaUrl } from "@/lib/storage";

export const dynamic = "force-dynamic";

export default async function CanPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const can = Number.isInteger(id) ? getCan(id) : null;
  if (!can) notFound();
  const photos = can.photos.map((p) => ({ file: mediaUrl(p.file)!, thumb: mediaUrl(p.thumb)! }));
  return (
    <>
      <header className="topbar">
        <Link href="/" className="back" aria-label="Retour">
          ‹
        </Link>
        <h1>{canTitle(can.fields, can.id)}</h1>
      </header>
      <main className="page">
        <CanEditor id={can.id} initial={can.fields} photos={photos} vocab={vocabulary()} label={can.label} />
      </main>
    </>
  );
}
