"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

type Facet = { value: string; count: number };

const LABELS: Record<string, string> = {
  collection: "Collection",
  serie: "Série",
  pays: "Pays",
  gout: "Goût",
  gamme: "Gamme",
  format: "Format",
  categorie: "Catégorie",
};

const ORDER = ["collection", "serie", "pays", "gout", "gamme", "format", "categorie"];

export function FilterBar({ facets, current }: { facets: Record<string, Facet[]>; current: Record<string, string | undefined> }) {
  const router = useRouter();
  const pathname = usePathname();
  const [q, setQ] = useState(current.q ?? "");

  function go(next: Record<string, string | undefined>) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...current, ...next })) if (v) qs.set(k, v);
    qs.delete("page");
    router.push(`${pathname}?${qs}`);
  }

  const active = ORDER.filter((k) => current[k]);

  return (
    <div className="filters">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          go({ q: q || undefined });
        }}
      >
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Rechercher : Iron Man, Japon, cherry…"
          enterKeyHint="search"
        />
      </form>
      <div className="chips">
        {ORDER.filter((k) => facets[k]?.length).map((k) => (
          <select
            key={k}
            className={current[k] ? "chip on" : "chip"}
            value={current[k] ?? ""}
            onChange={(e) => go({ [k]: e.target.value || undefined })}
            aria-label={LABELS[k]}
          >
            <option value="">{LABELS[k]}</option>
            {facets[k].map((f) => (
              <option key={f.value} value={f.value}>
                {f.value} ({f.count})
              </option>
            ))}
          </select>
        ))}
        {(active.length > 0 || current.q) && (
          <button
            className="chip clear"
            onClick={() => {
              setQ("");
              router.push(pathname);
            }}
          >
            ✕ Tout effacer
          </button>
        )}
      </div>
    </div>
  );
}
