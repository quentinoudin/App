"use client";

import { useState } from "react";
import { CATEGORIES, CanFields, ETATS, FIELD_LABELS, FORMATS, GAMMES } from "@/lib/schema";

export type Vocab = { collections: string[]; series: string[]; gouts: string[]; pays: string[] };

type Key = keyof CanFields;

type FieldDef =
  | { key: Key; kind: "text"; list?: keyof Vocab; placeholder?: string }
  | { key: Key; kind: "int" | "number" }
  | { key: Key; kind: "select"; options: readonly string[]; nullable?: boolean }
  | { key: Key; kind: "bool" }
  | { key: Key; kind: "date" }
  | { key: Key; kind: "textarea" }
  | { key: Key; kind: "list" };

const SECTIONS: { title: string; fields: FieldDef[]; half?: Key[] }[] = [
  {
    title: "Collection",
    fields: [
      { key: "categorie", kind: "select", options: CATEGORIES },
      { key: "collection", kind: "text", list: "collections", placeholder: "Marvel, Star Wars, Euro…" },
      { key: "serie", kind: "text", list: "series", placeholder: "Marvel Avengers 2019" },
      { key: "personnage_ou_sujet", kind: "text", placeholder: "Iron Man, Équipe de France…" },
      { key: "numero_dans_serie", kind: "int" },
      { key: "total_serie", kind: "int" },
      { key: "annee_serie", kind: "int" },
    ],
    half: ["numero_dans_serie", "total_serie"],
  },
  {
    title: "Boisson",
    fields: [
      { key: "marque", kind: "text" },
      { key: "gamme", kind: "select", options: GAMMES },
      { key: "gout", kind: "text", list: "gouts", placeholder: "Classique, Cherry, Vanille…" },
      { key: "sans_sucre", kind: "bool" },
      { key: "sans_cafeine", kind: "bool" },
    ],
  },
  {
    title: "Origine",
    fields: [
      { key: "pays", kind: "text", list: "pays" },
      { key: "code_pays", kind: "text", placeholder: "FR" },
      { key: "langues", kind: "list" },
    ],
    half: ["pays", "code_pays"],
  },
  {
    title: "Canette",
    fields: [
      { key: "volume_ml", kind: "int" },
      { key: "format", kind: "select", options: FORMATS },
      { key: "annee_estimee", kind: "int" },
      { key: "date_peremption", kind: "text" },
      { key: "code_barres", kind: "text" },
    ],
    half: ["volume_ml", "format", "annee_estimee", "date_peremption"],
  },
  {
    title: "Dans ma collection",
    fields: [
      { key: "quantite", kind: "int" },
      { key: "etat", kind: "select", options: ETATS, nullable: true },
      { key: "pleine", kind: "bool" },
      { key: "emplacement", kind: "text", placeholder: "Étagère 3, boîte B" },
      { key: "date_acquisition", kind: "date" },
      { key: "provenance", kind: "text", placeholder: "Brocante, voyage, échange…" },
      { key: "prix", kind: "number" },
      { key: "notes", kind: "textarea" },
    ],
    half: ["quantite", "etat"],
  },
  {
    title: "Textes",
    fields: [
      { key: "description", kind: "textarea" },
      { key: "texte_lu", kind: "textarea" },
    ],
  },
];

export function CanForm({
  value,
  onChange,
  uncertain = [],
  vocab,
}: {
  value: CanFields;
  onChange: (v: CanFields) => void;
  uncertain?: string[];
  vocab: Vocab;
}) {
  const set = <K extends Key>(k: K, v: CanFields[K]) => onChange({ ...value, [k]: v });

  return (
    <div className="form">
      {(Object.keys(vocab) as (keyof Vocab)[]).map((k) => (
        <datalist key={k} id={`dl-${k}`}>
          {vocab[k].map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
      ))}
      {SECTIONS.map((section) => (
        <fieldset key={section.title} className="section">
          <legend>{section.title}</legend>
          <div className="grid">
            {section.fields.map((f) => (
              <label
                key={f.key}
                className={[
                  "field",
                  section.half?.includes(f.key) ? "half" : "",
                  uncertain.includes(f.key) ? "uncertain" : "",
                ].join(" ")}
              >
                <span className="label">
                  {FIELD_LABELS[f.key]}
                  {uncertain.includes(f.key) && <em> à vérifier</em>}
                </span>
                <Input def={f} value={value[f.key]} onChange={(v) => set(f.key, v as never)} />
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

function Input({ def, value, onChange }: { def: FieldDef; value: unknown; onChange: (v: unknown) => void }) {
  switch (def.kind) {
    case "text":
      return (
        <input
          type="text"
          value={(value as string | null) ?? ""}
          placeholder={def.placeholder}
          list={def.list ? `dl-${def.list}` : undefined}
          onChange={(e) => onChange(e.target.value === "" ? (def.key === "marque" || def.key === "gout" ? "" : null) : e.target.value)}
        />
      );
    case "date":
      return (
        <input type="date" value={(value as string | null) ?? ""} onChange={(e) => onChange(e.target.value || null)} />
      );
    case "int":
    case "number":
      return (
        <input
          type="number"
          inputMode={def.kind === "int" ? "numeric" : "decimal"}
          step={def.kind === "int" ? 1 : "any"}
          value={value === null || value === undefined ? "" : String(value)}
          onChange={(e) => {
            if (e.target.value === "") return onChange(def.key === "quantite" ? 1 : null);
            const n = def.kind === "int" ? parseInt(e.target.value, 10) : parseFloat(e.target.value);
            onChange(Number.isNaN(n) ? null : n);
          }}
        />
      );
    case "select":
      return (
        <select
          value={(value as string | null) ?? ""}
          onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}
        >
          {def.nullable && <option value="">—</option>}
          {def.options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      );
    case "bool":
      return (
        <div className="segmented" role="radiogroup">
          {[
            { v: true, l: "Oui" },
            { v: false, l: "Non" },
            { v: null, l: "?" },
          ].map((o) => (
            <button
              type="button"
              key={o.l}
              role="radio"
              aria-checked={value === o.v}
              className={value === o.v ? "on" : ""}
              onClick={() => onChange(o.v)}
            >
              {o.l}
            </button>
          ))}
        </div>
      );
    case "textarea":
      return (
        <textarea rows={3} value={(value as string | null) ?? ""} onChange={(e) => onChange(e.target.value || (def.key === "notes" ? null : ""))} />
      );
    case "list":
      return <ListInput value={(value as string[] | null) ?? []} onChange={onChange} />;
  }
}

/** Liste séparée par des virgules ; le texte est gardé tel quel pendant la saisie. */
function ListInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(value.join(", "));
  return (
    <input
      type="text"
      value={text}
      placeholder="français, anglais"
      onChange={(e) => {
        setText(e.target.value);
        onChange(e.target.value.split(",").map((s) => s.trim()).filter(Boolean));
      }}
    />
  );
}
