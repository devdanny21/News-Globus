// Amtliche Warnungen: Erdbeben (USGS) und Katastrophen (GDACS), per Koordinate einem Land zugeordnet.
import { createHash } from "node:crypto";
import { XMLParser } from "fast-xml-parser";
import { z } from "zod";
import { COVERED } from "../lib/covered.ts";
import { countryAt, type Shape } from "../lib/geo.ts";
import type { Raw } from "../lib/types.ts";
import { USER_AGENT, decode, readLimited } from "./fetch.ts";
import { cleanTitle, cleanUrl } from "./parse.ts";

const USGS = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson";
const GDACS = "https://www.gdacs.org/xml/rss.xml";
const DAY = 24 * 60 * 60 * 1000;

export type Alert = { iso: string; raw: Raw };

/** Land am Punkt oder, vor der Küste, in bis zu etwa 200 km Umkreis. */
export function nearestCountry(shapes: Shape[], lat: number, lng: number): string | null {
  const stretch = 1 / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  for (const radius of [0, 0.5, 1, 1.8])
    for (let i = 0; i < (radius ? 12 : 1); i++) {
      const angle = (i / 12) * 2 * Math.PI;
      const x = lng + Math.cos(angle) * radius * stretch;
      const iso = countryAt(shapes, Math.max(-89, Math.min(89, lat + Math.sin(angle) * radius)), ((x + 540) % 360) - 180);
      if (iso) return iso;
    }
  return null;
}

function toAlert(shapes: Shape[], now: Date, source: string, title: string, link: string, time: number, lat: number, lng: number): Alert[] {
  const url = cleanUrl(link, "https://example.invalid");
  const age = now.getTime() - time;
  if (!title || !url || !(age <= DAY && age >= -600_000) || !Number.isFinite(lat) || !Number.isFinite(lng)) return [];
  const iso = nearestCountry(shapes, lat, lng);
  if (!iso || !COVERED.has(iso)) return [];
  const id = createHash("sha256").update(url).digest("hex").slice(0, 16);
  return [{ iso, raw: { id, title, lang: "en", url, source, publishedAt: new Date(Math.min(time, now.getTime())).toISOString(), hint: "alerts" } }];
}

const Quakes = z.object({
  features: z.array(z.object({
    properties: z.object({ title: z.string(), time: z.number(), url: z.string() }),
    geometry: z.object({ coordinates: z.array(z.number()).min(2) }),
  })),
});
export const parseUsgs = (json: unknown, shapes: Shape[], now: Date): Alert[] =>
  Quakes.parse(json).features.flatMap(({ properties: p, geometry: { coordinates: [lng = NaN, lat = NaN] } }) =>
    toAlert(shapes, now, "USGS", cleanTitle(p.title), p.url, p.time, lat, lng));

export function parseGdacs(xml: string, shapes: Shape[], now: Date): Alert[] {
  const doc = new XMLParser({ parseTagValue: false, isArray: (name) => name === "item" }).parse(xml) as { rss?: { channel?: { item?: Record<string, unknown>[] } } };
  if (!doc.rss?.channel) throw new Error("kein RSS");
  return (doc.rss.channel.item ?? []).flatMap((item) => {
    // Grün heißt bei GDACS: kaum Auswirkungen auf Menschen.
    if (!/^(orange|red)$/i.test(String(item["gdacs:alertlevel"] ?? ""))) return [];
    const [lat = NaN, lng = NaN] = String(item["georss:point"] ?? "").trim().split(/[\s,]+/).map(Number);
    return toAlert(shapes, now, "GDACS", cleanTitle(String(item.title ?? "")), String(item.link ?? ""), Date.parse(String(item.pubDate ?? "")), lat, lng);
  });
}

export async function fetchAlerts(shapes: Shape[], now: Date): Promise<Alert[]> {
  const get = async (url: string) => {
    const res = await fetch(url, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return decode(await readLimited(res), res.headers.get("content-type"));
  };
  const parts = await Promise.allSettled([
    get(USGS).then((t) => parseUsgs(JSON.parse(t), shapes, now)),
    get(GDACS).then((t) => parseGdacs(t, shapes, now)),
  ]);
  return parts.flatMap((p, i) => {
    if (p.status === "fulfilled") return p.value;
    console.error(`${i ? "GDACS" : "USGS"}: ${p.reason instanceof Error ? p.reason.message : p.reason}`);
    return [];
  });
}
