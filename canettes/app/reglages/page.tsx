import Link from "next/link";
import { SettingsForm } from "@/components/SettingsForm";
import { settingsState } from "@/lib/settings";
import { MODELS } from "@/lib/models";

export const dynamic = "force-dynamic";

export default function SettingsPage() {
  return (
    <>
      <header className="topbar">
        <Link href="/" className="back" aria-label="Retour">‹</Link>
        <h1>Réglages</h1>
      </header>
      <main className="page">
        <SettingsForm initial={settingsState()} models={MODELS.map((m) => ({ id: m.id, label: m.label }))} />
      </main>
    </>
  );
}
