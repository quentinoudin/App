import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BenchCaseView } from "@/components/BenchCaseView";
import { getBenchCase } from "@/lib/bench";
import { modelInfos } from "@/lib/models";
import { mediaUrl } from "@/lib/storage";

export const dynamic = "force-dynamic";

export default async function BenchCasePage({ params }: { params: Promise<{ id: string }> }) {
  const c = getBenchCase(Number((await params).id));
  if (!c) notFound();
  const initial = { ...c, photos: c.photos.map((p) => ({ file: mediaUrl(p.file)!, thumb: mediaUrl(p.thumb)! })) };
  return (
    <>
      <header className="topbar">
        <Link href="/tester" className="back" aria-label="Retour">‹</Link>
        <h1>Test n° {c.id}</h1>
      </header>
      <main className="page wide">
        <Suspense>
          <BenchCaseView initial={initial} models={modelInfos()} />
        </Suspense>
      </main>
    </>
  );
}
