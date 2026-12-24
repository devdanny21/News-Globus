import { z } from "zod";

export const CATEGORIES = ["general", "politics", "economy", "tech", "sport", "culture"] as const;
export const REGIONS = ["eu", "europe", "americas", "mideast", "asia", "africa", "oceania"] as const;
export type Category = (typeof CATEGORIES)[number];
export type Region = (typeof REGIONS)[number];
export type Lang = "en" | "de";

const httpUrl = z.string().refine((s) => /^https?:\/\//i.test(s) && URL.canParse(s), "http(s) only");
const iso = z.string().regex(/^[A-Z]{2}$/);

export const Article = z.object({
  id: z.string(),
  title: z.string().min(1),
  lang: z.string(),
  en: z.string().optional(),
  de: z.string().optional(),
  url: httpUrl,
  source: z.string(),
  state: z.boolean().optional(),
  publishedAt: z.iso.datetime(),
  category: z.enum(CATEGORIES),
  mentions: z.array(iso),
});
export type Article = z.infer<typeof Article>;

export const News = z.object({
  generatedAt: z.iso.datetime(),
  countries: z.record(iso, z.array(Article)),
});
export type News = z.infer<typeof News>;

export const Brief = z.object({
  date: z.iso.date(),
  generatedAt: z.iso.datetime(),
  summarized: z.boolean(),
  posted: z.boolean(),
  sections: z.array(
    z.object({
      region: z.enum(REGIONS),
      items: z.array(z.object({ iso, en: z.string(), de: z.string(), url: httpUrl, source: z.string() })),
    }),
  ),
});
export type Brief = z.infer<typeof Brief>;

export const Feed = z.object({
  country: iso,
  source: z.string(),
  url: httpUrl,
  lang: z.string().regex(/^[a-z]{2}$/),
  category: z.enum(CATEGORIES).optional(),
  state: z.boolean().optional(),
});
export type Feed = z.infer<typeof Feed>;

export type Country = { iso: string; en: string; de: string; region: Region; lat: number; lng: number; span: number };

/** Titel in der gewünschten Sprache; ohne Übersetzung bleibt das Original stehen. */
export function localTitle(a: Article, lang: Lang): { text: string; lang: string; translated: boolean } {
  const translated = a.lang === lang ? undefined : a[lang];
  return translated ? { text: translated, lang, translated: true } : { text: a.title, lang: a.lang, translated: false };
}
