import type { Cache, Feed, Raw } from "../lib/types.ts";
import { parseFeed } from "./parse.ts";

const MAX_BYTES = 5_000_000;
const TIMEOUT_MS = 10_000;
const DAY = 24 * 60 * 60 * 1000;
const PER_FEED = 40;

export const USER_AGENT = "Mozilla/5.0 (compatible; news-globus RSS reader)";
type Entry = Cache["feeds"][string];
/** Was der Abruf braucht; Länder- und Themen-Feeds haben beide diese Felder. */
export type Source = Omit<Feed, "country">;

export function decode(bytes: Uint8Array, contentType: string | null): string {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 200));
  const charset = /charset=["']?([\w-]+)/i.exec(contentType ?? "")?.[1] ?? /encoding=["']([\w-]+)/i.exec(head)?.[1];
  try {
    return new TextDecoder(charset ?? "utf-8").decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

export async function readLimited(res: Response): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of res.body ?? []) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new Error("Antwort zu groß");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export type FeedResult<F extends Source = Feed> = { feed: F; entry: Entry; total: number; sampleDate?: string; error?: string };

/** Holt einen Feed, mit ETag/Last-Modified. Bei Ausfall gelten die gemerkten Artikel bis zum Ende ihrer 24 Stunden. */
export async function fetchFeed<F extends Source>(feed: F, now: Date, old?: Entry): Promise<FeedResult<F>> {
  const kept: Raw[] = (old?.articles ?? []).filter((a) => now.getTime() - Date.parse(a.publishedAt) < DAY);
  try {
    const res = await fetch(feed.url, {
      headers: {
        "user-agent": USER_AGENT,
        accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5",
        ...(old?.etag && { "if-none-match": old.etag }),
        ...(old?.modified && { "if-modified-since": old.modified }),
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const etag = res.headers.get("etag") ?? undefined;
    const modified = res.headers.get("last-modified") ?? undefined;
    if (res.status === 304) {
      // Kategorie und Kennzeichnung folgen immer der aktuellen Feed-Liste.
      const articles = kept.map((a) => ({ ...a, hint: feed.category, state: feed.state }));
      return { feed, total: articles.length, entry: { etag: etag ?? old?.etag, modified: modified ?? old?.modified, at: now.toISOString(), articles } };
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error(`HTTP ${res.status}`);
    }
    const { articles, total, sampleDate } = parseFeed(decode(await readLimited(res), res.headers.get("content-type")), feed, now);
    return { feed, total, sampleDate, entry: { etag, modified, at: now.toISOString(), articles: articles.slice(0, PER_FEED) } };
  } catch (error) {
    const reason = error instanceof Error ? (error.cause instanceof Error ? error.cause.message : error.message) : String(error);
    return {
      feed, total: 0, error: reason.split("\n")[0]?.slice(0, 160) || "unbekannter Fehler",
      entry: { ...old, at: now.toISOString(), downSince: old?.downSince ?? now.toISOString(), articles: kept },
    };
  }
}

/** Ein Umlauf: je Gruppe (Land oder Thema) die Quelle, die am längsten nicht dran war. Antwortet sie nicht, gleich die nächste. Der Rest kommt aus dem Cache. */
export async function fetchRotating<F extends Source>(feeds: F[], group: (feed: F) => string, now: Date, cache: Cache): Promise<FeedResult<F>[]> {
  const age = (f: F) => cache.feeds[f.url]?.at ?? "";
  const queues = [...Map.groupBy(feeds, group).values()].map((list) => list.toSorted((a, b) => age(a).localeCompare(age(b))));
  const fresh = new Map<string, FeedResult<F>>();
  for (const turn of [0, 1]) {
    const picks = queues.flatMap((q) => (turn > 0 && !fresh.get(q[turn - 1]!.url)?.error ? [] : q[turn] ?? []));
    for (const result of await fetchAll(picks, now, cache, 16)) fresh.set(result.feed.url, result);
  }
  return feeds.map((feed) => {
    const entry = cache.feeds[feed.url] ?? { articles: [] };
    const articles = entry.articles.filter((a) => now.getTime() - Date.parse(a.publishedAt) < DAY).map((a) => ({ ...a, hint: feed.category, state: feed.state }));
    return fresh.get(feed.url) ?? { feed, total: articles.length, entry: { ...entry, articles }, ...(entry.downSince && { error: "zuletzt nicht erreichbar" }) };
  });
}

/** Höchstens `limit` Aufgaben zugleich und nie zwei mit demselben Schlüssel (hier: Domain). */
export async function poolByKey<T, R>(items: T[], limit: number, key: (item: T) => string, task: (item: T) => Promise<R>): Promise<R[]> {
  const groups = Map.groupBy(items.map((item, index) => ({ item, index })), ({ item }) => key(item));
  // Lange Gruppen zuerst, damit am Ende nicht alle auf eine Domain warten.
  const queue = [...groups.values()].sort((a, b) => b.length - a.length);
  const results: R[] = new Array(items.length);
  await Promise.all(
    Array.from({ length: limit }, async () => {
      for (let group = queue.shift(); group; group = queue.shift())
        for (const { item, index } of group) results[index] = await task(item);
    }),
  );
  return results;
}
export const fetchAll = <F extends Source>(feeds: F[], now: Date, cache?: Cache, limit = 8) =>
  poolByKey(feeds, limit, (f) => new URL(f.url).hostname.replace(/^www\./, ""), (f) => fetchFeed(f, now, cache?.feeds[f.url]));
