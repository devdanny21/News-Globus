"use client";

import { useState } from "react";
import { categoryNames, ui } from "@/lib/i18n";
import { CATEGORIES, localTitle, type Article, type Category, type Lang } from "@/lib/types";

export const formatTime = (iso: string, lang: Lang) =>
  new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export function CountryNews({ articles, lang }: { articles: Article[]; lang: Lang }) {
  const [wanted, setWanted] = useState<Category | "all">("all");
  const present = CATEGORIES.filter((c) => articles.some((a) => a.category === c));
  const active = wanted !== "all" && present.includes(wanted) ? wanted : "all";
  const shown = active === "all" ? articles : articles.filter((a) => a.category === active);
  return (
    <>
      {present.length > 1 && (
        <div className="flex shrink-0 gap-1.5 overflow-x-auto px-5 py-1.5">
          {(["all", ...present] as const).map((c) => (
            <button key={c} aria-pressed={active === c} onClick={() => setWanted(c)} className="h-9 shrink-0 rounded-full px-3.5 text-sm font-medium text-haze hover:text-paper aria-pressed:bg-paper aria-pressed:text-night">
              {c === "all" ? ui[lang].all : categoryNames[lang][c]}
            </button>
          ))}
        </div>
      )}
      <ul className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">
        {shown.map((a) => {
          const title = localTitle(a, lang);
          return (
            <li key={a.id} className="border-b border-white/10 py-4 last:border-0">
              <a href={a.url} target="_blank" rel="noopener noreferrer" lang={title.lang} dir="auto" className="block text-[1.0625rem] leading-snug font-semibold text-pretty hover:underline">
                {title.text}
              </a>
              {title.translated && <p lang={a.lang} dir="auto" className="mt-1 text-sm leading-snug text-haze">{a.title}</p>}
              <p className="mt-1.5 flex flex-wrap gap-x-3 text-sm text-haze">
                <span className="text-paper/90">{a.source}</span>
                <time dateTime={a.publishedAt}>{formatTime(a.publishedAt, lang)}</time>
                {a.state && <span className="text-arc">{ui[lang].state}</span>}
              </p>
            </li>
          );
        })}
      </ul>
    </>
  );
}
