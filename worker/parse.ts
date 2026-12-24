import { createHash } from "node:crypto";
import { XMLParser } from "fast-xml-parser";
import type { Article, Feed } from "../lib/types.ts";
import { classify } from "./classify.ts";

const DAY = 24 * 60 * 60 * 1000;
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  htmlEntities: true,
  parseTagValue: false,
  isArray: (name) => ["item", "entry", "link", "category"].includes(name),
});

type Node = Record<string, unknown>;
const isNode = (v: unknown): v is Node => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === "" ? [] : [v]);
const text = (v: unknown): string => {
  const first = Array.isArray(v) ? v[0] : v;
  if (isNode(first)) return text(first["#text"] ?? first["@term"]);
  return first === undefined || first === null ? "" : String(first);
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export function cleanTitle(raw: string): string {
  return raw
    .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) => {
      if (name) return ENTITIES[name.toLowerCase()] ?? all;
      const code = dec ? Number(dec) : parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

/** Entfernt Tracking-Parameter und Fragmente, damit gleiche Artikel gleich aussehen. */
export function cleanUrl(raw: string, base: string): string | null {
  if (!URL.canParse(raw.trim(), base)) return null;
  const url = new URL(raw.trim(), base);
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  url.hash = "";
  for (const key of [...url.searchParams.keys()])
    if (/^(utm_|at_|fbclid|gclid|xtor|traffic_source|ref$|cmp$)/i.test(key)) url.searchParams.delete(key);
  return url.href;
}

function linkOf(entry: Node): string {
  for (const link of list(entry.link)) {
    if (typeof link === "string") return link;
    if (isNode(link) && link["@href"] && (link["@rel"] ?? "alternate") === "alternate") return String(link["@href"]);
    if (isNode(link) && link["#text"]) return String(link["#text"]);
  }
  const guid = text(entry.guid);
  return /^https?:/.test(guid) ? guid : "";
}

/** RSS 2.0, RSS 1.0 (RDF) und Atom. Wirft, wenn das Dokument kein Feed ist. */
export function parseFeed(xml: string, feed: Feed, now: Date): { total: number; articles: Article[]; sampleDate?: string } {
  const doc: unknown = parser.parse(xml);
  const root = isNode(doc) ? doc : {};
  const rss = isNode(root.rss) ? root.rss.channel : undefined;
  const rdf = root["rdf:RDF"];
  const holder = isNode(rss) ? rss.item : isNode(rdf) ? rdf.item : isNode(root.feed) ? root.feed.entry : undefined;
  if (!isNode(rss) && !isNode(rdf) && !isNode(root.feed)) throw new Error("kein RSS/Atom");

  const entries = list(holder).filter(isNode);
  const dateOf = (entry: Node) => text(entry.pubDate ?? entry.published ?? entry["dc:date"] ?? entry.updated);
  const articles = entries.flatMap((entry): Article[] => {
    const title = cleanTitle(text(entry.title));
    const url = cleanUrl(linkOf(entry), feed.url);
    const time = Date.parse(dateOf(entry));
    if (!title || !url || Number.isNaN(time)) return [];
    const age = now.getTime() - time;
    if (age > DAY || age < -10 * 60 * 1000) return [];
    const tags = list(entry.category).map(text).join(" ");
    return [
      {
        id: createHash("sha256").update(url).digest("hex").slice(0, 16),
        title,
        lang: feed.lang,
        url,
        source: feed.source,
        ...(feed.state && { state: true }),
        publishedAt: new Date(Math.min(time, now.getTime())).toISOString(),
        category: feed.category ?? classify(`${title} ${tags}`),
        mentions: [],
      },
    ];
  });
  return { total: entries.length, articles, sampleDate: entries[0] && dateOf(entries[0]) };
}

export const titleKey = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Neueste zuerst, gleiche URL oder gleicher Titel nur einmal. */
export function dedupe(articles: Article[]): Article[] {
  const seen = new Set<string>();
  return articles
    .toSorted((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .filter((a) => {
      const key = titleKey(a.title) || a.id;
      if (seen.has(a.id) || seen.has(key)) return false;
      seen.add(a.id).add(key);
      return true;
    });
}

/** Wechselt zwischen den Quellen ab, damit ein lauter Feed das Land nicht füllt. */
export function pick(articles: Article[], limit: number): Article[] {
  const rank = new Map<string, number>();
  return dedupe(articles)
    .map((a) => {
      const n = rank.get(a.source) ?? 0;
      rank.set(a.source, n + 1);
      return { a, n };
    })
    .toSorted((x, y) => x.n - y.n)
    .slice(0, limit)
    .map(({ a }) => a)
    .toSorted((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}
