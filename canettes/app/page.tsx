import Link from "next/link";
import { FilterBar } from "@/components/FilterBar";
import { FILTER_KEYS, Filters, facets, listCans } from "@/lib/db";
import { mediaUrl } from "@/lib/storage";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 120;

function flag(code: string | null) {
  if (!code || !/^[A-Z]{2}$/.test(code)) return "";
  return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const filters: Filters = { q: sp.q };
  for (const k of FILTER_KEYS) if (sp[k]) filters[k] = sp[k];
  const page = Math.max(1, Number(sp.page) || 1);
  const { items, total } = listCans(filters, PAGE_SIZE, (page - 1) * PAGE_SIZE);
  const allFacets = facets();
  const totalAll = allFacets.categorie.reduce((n, f) => n + f.count, 0);
  const pages = Math.ceil(total / PAGE_SIZE);
  const pageHref = (p: number) => {
    const qs = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]);
    qs.set("page", String(p));
    return `/?${qs}`;
  };

  return (
    <>
      <header className="topbar">
        <h1>Canettothèque</h1>
        <Link className="topbar-action" href="/reglages" aria-label="Réglages">
          ⚙️
        </Link>
        <Link className="topbar-action" href="/tester" aria-label="Comparatif des IA">
          🧪
        </Link>
        <a className="topbar-action" href="/api/export" download>
          ⬇︎ Excel
        </a>
      </header>
      <main className="page">
        <p className="stats">
          <strong>{totalAll}</strong> canette{totalAll > 1 ? "s" : ""} ·{" "}
          {allFacets.pays.length} pays · {allFacets.collection.length} collection{allFacets.collection.length > 1 ? "s" : ""}
        </p>

        <FilterBar facets={allFacets} current={filters} />

        {total !== totalAll && <p className="muted">{total} résultat(s)</p>}

        {items.length === 0 ? (
          <div className="empty">
            {totalAll === 0 ? (
              <>
                <p className="big">La collection est vide pour l&apos;instant.</p>
                <p className="muted">Appuie sur le bouton rouge pour ajouter la première canette.</p>
              </>
            ) : (
              <p>Aucune canette ne correspond.</p>
            )}
          </div>
        ) : (
          <ul className="gallery">
            {items.map((c) => (
              <li key={c.id}>
                <Link href={`/canette/${c.id}`}>
                  <div className="can-img">
                    {c.thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={mediaUrl(c.thumb)!} alt="" loading="lazy" />
                    ) : (
                      <div className="noimg" />
                    )}
                    {c.quantite > 1 && <span className="qty">×{c.quantite}</span>}
                  </div>
                  <div className="can-text">
                    <strong>
                      {c.personnage_ou_sujet ?? c.serie ?? c.collection ?? (c.gout !== "Classique" ? c.gout : c.gamme)}
                      {c.numero_dans_serie != null && (
                        <span className="num">
                          {" "}
                          n°{c.numero_dans_serie}
                          {c.total_serie ? `/${c.total_serie}` : ""}
                        </span>
                      )}
                    </strong>
                    <span className="muted">
                      {flag(c.code_pays)} {[c.serie ?? c.collection, c.volume_ml ? `${c.volume_ml} ml` : null].filter(Boolean).join(" · ")}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {pages > 1 && (
          <nav className="pager">
            {page > 1 && <Link href={pageHref(page - 1)} className="btn small">‹ Précédent</Link>}
            <span className="muted">Page {page} / {pages}</span>
            {page < pages && <Link href={pageHref(page + 1)} className="btn small">Suivant ›</Link>}
          </nav>
        )}
      </main>
      <Link href="/ajouter" className="fab" aria-label="Ajouter une canette">
        +
      </Link>
    </>
  );
}
