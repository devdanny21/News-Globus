import { useCallback, useEffect, useState } from "react";
import { Brief, News, Top } from "./types.ts";

const BASE = process.env.NEXT_PUBLIC_DATA_URL || `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/data`;
const REFRESH_MS = 60 * 1000;

export type Data = { status: "loading" | "ready" | "missing" | "error"; news: News | null; brief: Brief | null; top: Top | null };

async function get(name: string): Promise<unknown> {
  const res = await fetch(`${BASE}/${name}`, { cache: "no-cache", signal: AbortSignal.timeout(20_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export function useData(): Data & { reload: () => void } {
  const [data, setData] = useState<Data>({ status: "loading", news: null, brief: null, top: null });
  const reload = useCallback(async () => {
    try {
      const [news, brief, top] = await Promise.all([get("news.json"), get("brief.json").catch(() => null), get("top.json").catch(() => null)]);
      // Gleicher Stand: nichts neu zeichnen.
      const stamp = (v: unknown) => (v as { generatedAt?: string } | null)?.generatedAt;
      setData((old) => old.news && stamp(news) === old.news.generatedAt && stamp(top) === old.top?.generatedAt && stamp(brief) === old.brief?.generatedAt ? old : {
        status: news ? "ready" : "missing",
        news: news ? News.parse(news) : null,
        brief: Brief.nullable().catch(null).parse(brief),
        top: Top.nullable().catch(null).parse(top),
      });
    } catch {
      // Schon geladene Nachrichten bleiben sichtbar, wenn nur das Auffrischen scheitert.
      setData((old) => (old.news ? old : { ...old, status: "error" }));
    }
  }, []);
  useEffect(() => {
    const first = setTimeout(reload, 0);
    const timer = setInterval(() => { if (!document.hidden) void reload(); }, REFRESH_MS);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [reload]);
  return { ...data, reload };
}
