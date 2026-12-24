import { z } from "zod";

export const CATEGORIES = ["politics", "alerts", "tech", "finance"] as const;
export const REGIONS = ["eu", "europe", "northamerica", "southamerica", "mideast", "asia", "africa", "oceania"] as const;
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
  /** Zahl der Quellen, die über dasselbe berichten. */
  sources: z.int().positive(),
});
export type Article = z.infer<typeof Article>;

export const News = z.object({
  generatedAt: z.iso.datetime(),
  /** `down`: Zurzeit ist keine Quelle des Landes erreichbar. */
  countries: z.record(iso, z.object({ down: z.boolean(), articles: z.array(Article) })),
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

export const TOPICS = ["ai", "cyber"] as const;
export type Topic = (typeof TOPICS)[number];
export const TopicFeed = Feed.omit({ country: true, category: true }).extend({ topic: z.enum(TOPICS) });
export type TopicFeed = z.infer<typeof TopicFeed>;

/** Artikel vor der Einordnung; `hint` ist die Kategorie des Feeds. */
export const Raw = Article.omit({ category: true, sources: true }).extend({ hint: z.enum(CATEGORIES).optional() });
export type Raw = z.infer<typeof Raw>;

export const Story = Article.omit({ category: true });
export type Story = z.infer<typeof Story>;
/** Sicherheitslücke, die laut CISA bereits ausgenutzt wird. */
export const Cve = z.object({ id: z.string().regex(/^CVE-\d{4}-\d{4,}$/), product: z.string(), name: z.string(), added: z.iso.date(), ransomware: z.boolean() });
export type Cve = z.infer<typeof Cve>;
export const Top = z.object({
  generatedAt: z.iso.datetime(),
  world: z.array(Story.extend({ iso, countries: z.int().positive() })),
  ai: z.array(Story),
  cyber: z.array(Story),
  cves: z.array(Cve),
});
export type Top = z.infer<typeof Top>;

/** Gedächtnis des Workers zwischen zwei Läufen. Die Seite lädt es nicht. */
export const Cache = z.object({
  feeds: z.record(z.string(), z.object({
    etag: z.string().optional(),
    modified: z.string().optional(),
    downSince: z.iso.datetime().optional(), at: z.string().optional(),
    articles: z.array(Raw),
  })),
  titles: z.record(z.string(), z.object({ title: z.string(), en: z.string().optional(), de: z.string().optional() })),
});
export type Cache = z.infer<typeof Cache>;

export type City = { en: string; de: string; lat: number; lng: number; pop: number };
export type Country = { iso: string; en: string; de: string; region: Region; lat: number; lng: number; span: number };

/** Titel in der gewünschten Sprache. Fehlt Deutsch, steht dort Englisch; Deutsch und Englisch bleiben sonst im Original. */
export function localTitle(a: Pick<Article, "title" | "lang" | "en" | "de">, lang: Lang): { text: string; lang: string; translated: boolean } {
  const translated = a.lang === lang ? undefined : a[lang];
  if (translated) return { text: translated, lang, translated: true };
  return a.lang !== "de" && a.lang !== "en" && a.en ? { text: a.en, lang: "en", translated: true } : { text: a.title, lang: a.lang, translated: false };
}
