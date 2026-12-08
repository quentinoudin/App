import Link from "next/link";
import { AddFlow } from "@/components/AddFlow";
import { vocabulary } from "@/lib/db";

export const dynamic = "force-dynamic";

export default function AddPage() {
  return (
    <>
      <header className="topbar">
        <Link href="/" className="back" aria-label="Retour">
          ‹
        </Link>
        <h1>Nouvelle canette</h1>
      </header>
      <main className="page">
        <AddFlow vocab={vocabulary()} />
      </main>
    </>
  );
}
