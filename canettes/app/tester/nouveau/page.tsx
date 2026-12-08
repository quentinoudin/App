import Link from "next/link";
import { BenchNew } from "@/components/BenchNew";
import { modelInfos } from "@/lib/models";

export const dynamic = "force-dynamic";

export default function NewBenchPage() {
  return (
    <>
      <header className="topbar">
        <Link href="/tester" className="back" aria-label="Retour">‹</Link>
        <h1>Nouveau test</h1>
      </header>
      <main className="page">
        <BenchNew models={modelInfos()} mock={process.env.AI_MOCK === "1"} />
      </main>
    </>
  );
}
