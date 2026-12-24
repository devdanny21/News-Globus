import { CATEGORIES, localTitle, type Article, type Raw } from "../lib/types.ts";
import { KEYWORD_LANGS, classify, type Verdict } from "./classify.ts";
import { dedupe } from "./parse.ts";

const PER_CATEGORY = 5;

export const tokens = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []);
export function similar(a: Set<string>, b: Set<string>): boolean {
  const shared = a.intersection(b).size;
  return shared >= 2 && shared / Math.min(a.size, b.size) >= 0.5;
}

/** Erst die Feed-Kategorie, dann Stichwörter im Original oder in der Übersetzung. */
export function verdict(a: Raw): Verdict {
  if (a.hint) return a.hint;
  const text = KEYWORD_LANGS.has(a.lang) ? a.title : a.en;
  return text ? classify(text) : "unclear";
}

/**
 * Fasst Berichte über dasselbe zusammen und wählt je Kategorie die besten fünf:
 * zuerst nach Zahl der Quellen, dann nach Aktualität. Unklares fällt weg.
 */
export function select(raw: Raw[]): Article[] {
  const groups: { words: Set<string>; sources: Set<string>; article: Article }[] = [];
  for (const { hint, ...a } of dedupe(raw)) {
    const category = verdict({ ...a, hint });
    if (category === "unclear" || category === "drop") continue;
    const words = tokens(localTitle(a, "en").text);
    const group = groups.find((g) => g.article.category === category && similar(g.words, words));
    if (group) group.sources.add(a.source);
    else groups.push({ words, sources: new Set([a.source]), article: { ...a, category, sources: 1 } });
  }
  const all = groups.map(({ article, sources }) => ({ ...article, sources: sources.size }));
  return CATEGORIES.flatMap((category) =>
    all.filter((a) => a.category === category)
      .toSorted((a, b) => b.sources - a.sources || b.publishedAt.localeCompare(a.publishedAt))
      .slice(0, PER_CATEGORY),
  );
}
