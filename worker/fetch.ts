import type { Article, Feed } from "../lib/types.ts";
import { parseFeed } from "./parse.ts";

const MAX_BYTES = 5_000_000;
const TIMEOUT_MS = 20_000;

export function decode(bytes: Uint8Array, contentType: string | null): string {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 200));
  const charset = /charset=["']?([\w-]+)/i.exec(contentType ?? "")?.[1] ?? /encoding=["']([\w-]+)/i.exec(head)?.[1];
  try {
    return new TextDecoder(charset ?? "utf-8").decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

async function readLimited(res: Response): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of res.body ?? []) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new Error("Antwort zu groß");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export type FeedResult = { feed: Feed; total: number; articles: Article[]; sampleDate?: string; error?: string };

export async function fetchFeed(feed: Feed, now: Date): Promise<FeedResult> {
  try {
    const res = await fetch(feed.url, {
      headers: { "user-agent": "Mozilla/5.0 (compatible; news-globus RSS reader)", accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { feed, ...parseFeed(decode(await readLimited(res), res.headers.get("content-type")), feed, now) };
  } catch (error) {
    const reason = error instanceof Error ? (error.cause instanceof Error ? error.cause.message : error.message) : String(error);
    return { feed, total: 0, articles: [], error: reason.split("\n")[0]?.slice(0, 160) };
  }
}

/** Führt `task` für alle Einträge aus, höchstens `limit` gleichzeitig. */
export async function pool<T, R>(items: T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      for (let i = next++; i < items.length; i = next++) results[i] = await task(items[i] as T);
    }),
  );
  return results;
}
