import { geoContains, geoDistance } from "d3-geo";
import type { MultiPolygon } from "geojson";
import type { Country } from "./types.ts";

export type Shape = { iso: string; bbox: [w: number, s: number, e: number, n: number]; geometry: MultiPolygon };

/** Land an einer Koordinate, sonst null (Ozean). */
export function countryAt(shapes: Shape[], lat: number, lng: number): string | null {
  const hit = shapes.find(({ bbox: [w, s, e, n], geometry }) =>
    lat >= s && lat <= n && (w <= e ? lng >= w && lng <= e : lng >= w || lng <= e) && geoContains(geometry, [lng, lat]),
  );
  return hit?.iso ?? null;
}

/** Wie `countryAt`, aber Kleinstaaten haben eine größere unsichtbare Trefferfläche (`reach` in Grad). */
export function countryNear(shapes: Shape[], countries: Iterable<Country>, lat: number, lng: number, reach: number): string | null {
  let best: { iso: string; d: number } | null = null;
  for (const c of countries) {
    if (c.span > 2.5) continue;
    const d = (geoDistance([lng, lat], [c.lng, c.lat]) * 180) / Math.PI;
    if (d < reach && (!best || d < best.d)) best = { iso: c.iso, d };
  }
  return best?.iso ?? countryAt(shapes, lat, lng);
}

/** Kamerahöhe, bei der das Land gut ins Bild passt: Malta nah, Russland fern. */
export const altitudeFor = (span: number) => Math.min(2.2, Math.max(0.15, span / 16));

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function searchCountries(countries: Country[], query: string, limit = 7): Country[] {
  const q = fold(query.trim());
  if (!q) return [];
  return countries
    .flatMap((c) => {
      const names = [fold(c.de), fold(c.en)];
      const rank = c.iso.toLowerCase() === q ? 0 : names.some((n) => n.startsWith(q)) ? 1 : names.some((n) => n.includes(q)) ? 2 : 3;
      return rank < 3 ? [{ c, rank }] : [];
    })
    .toSorted((a, b) => a.rank - b.rank || a.c.de.localeCompare(b.c.de))
    .slice(0, limit)
    .map(({ c }) => c);
}
