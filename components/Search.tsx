"use client";

import { useId, useState } from "react";
import { searchCountries } from "@/lib/geo";
import { ui } from "@/lib/i18n";
import type { Country, Lang } from "@/lib/types";

export function Search({ countries, lang, onSelect }: { countries: Country[]; lang: Lang; onSelect: (iso: string) => void }) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const results = searchCountries(countries, query);
  const expanded = open && query.trim() !== "";

  function choose(country: Country | undefined) {
    if (!country) return;
    onSelect(country.iso);
    setQuery("");
    setOpen(false);
  }
  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step && results.length) {
      e.preventDefault();
      setIndex((index + step + results.length) % results.length);
    } else if (e.key === "Enter") {
      // Sonst löst derselbe Tastendruck den Schließen-Knopf aus, den das Panel gleich fokussiert.
      e.preventDefault();
      choose(results[index]);
    }
    else if (e.key === "Escape" && expanded) {
      e.stopPropagation();
      setOpen(false);
    }
  }

  return (
    <div className="relative w-full max-w-72" onBlur={() => setOpen(false)}>
      <input
        role="combobox"
        aria-label={ui[lang].search}
        aria-expanded={expanded}
        aria-controls={`${id}-list`}
        aria-activedescendant={expanded && results[index] ? `${id}-${results[index].iso}` : undefined}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder={ui[lang].search}
        value={query}
        onChange={(e) => { setQuery(e.target.value); setIndex(0); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className="glass h-11 w-full rounded-full px-4 text-base md:px-5"
      />
      <ul id={`${id}-list`} role="listbox" aria-label={ui[lang].search} hidden={!expanded} className="glass absolute inset-x-0 top-13 rounded-2xl p-1.5">
        {results.map((c, i) => (
          <li
            key={c.iso}
            id={`${id}-${c.iso}`}
            role="option"
            aria-selected={i === index}
            // Der Klick soll dem Eingabefeld den Fokus nicht vor der Auswahl nehmen.
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => choose(c)}
            onPointerEnter={() => setIndex(i)}
            className="rounded-xl px-3.5 py-2.5 aria-selected:bg-white/12"
          >
            {c[lang]}
          </li>
        ))}
        {results.length === 0 && <li className="px-3.5 py-2.5 text-haze">{ui[lang].noMatch}</li>}
      </ul>
    </div>
  );
}
