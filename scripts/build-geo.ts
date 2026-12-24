// Erzeugt die Geodaten aus Natural Earth 1:50m (public domain).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { geoArea, geoBounds, geoContains, type GeoPermissibleObjects } from "d3-geo";
import type { Feature, MultiPolygon, Polygon, Position } from "geojson";

const SOURCE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_admin_0_countries.geojson";
const STEP = 0.95; // Grad zwischen zwei Punkten
const EU = new Set("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE".split(" "));

// Natural Earth führt hier Langformen, die in Schlagzeilen kaum vorkommen.
const NAMES: Record<string, [en: string, de: string]> = {
  CN: ["China", "China"], TW: ["Taiwan", "Taiwan"], US: ["United States", "USA"], GB: ["United Kingdom", "Großbritannien"],
};

type Props = Record<string, string | number>;
type Shape = Feature<Polygon | MultiPolygon, Props>;

function region(iso: string, p: Props): string {
  if (EU.has(iso)) return "eu";
  if (p.SUBREGION === "Western Asia" || iso === "IR" || iso === "EG") return "mideast";
  if (p.CONTINENT === "Europe") return "europe";
  if (String(p.CONTINENT).includes("America")) return "americas";
  if (p.CONTINENT === "Africa") return "africa";
  if (p.CONTINENT === "Oceania") return "oceania";
  return "asia";
}

const file = process.argv[2];
const text = file ? readFileSync(file, "utf8") : await (await fetch(SOURCE)).text();
const shapes = (JSON.parse(text).features as Shape[])
  .filter((f) => /^[A-Z]{2}$/.test(String(f.properties.ISO_A2_EH)) && f.properties.ISO_A2_EH !== "AQ")
  // Einige Gebiete teilen sich einen Code (z. B. AU). Das bevölkerungsreichste vertritt ihn.
  .sort((a, b) => Number(b.properties.POP_EST) - Number(a.properties.POP_EST));

const round = (ring: Position[]): Position[] =>
  ring.map(([x = 0, y = 0]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);

const seen = new Set<string>();
const countries = shapes.flatMap((f) => {
  const iso = String(f.properties.ISO_A2_EH);
  if (seen.has(iso)) return [];
  seen.add(iso);
  const polygons = (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates).map((p) => p.map(round));
  const geometry: MultiPolygon = { type: "MultiPolygon", coordinates: polygons };
  const [[w, s], [e, n]] = geoBounds(geometry as GeoPermissibleObjects);
  // Für den Zoom zählt das größte Teilstück, sonst zieht Französisch-Guayana Frankreich über den Atlantik.
  const main = polygons
    .map((coordinates) => ({ type: "Polygon" as const, coordinates }))
    .reduce((a, b) => (geoArea(b) > geoArea(a) ? b : a));
  const [[mw, ms], [me, mn]] = geoBounds(main);
  const span = Math.max(mn - ms, mw <= me ? me - mw : me + 360 - mw);
  return [{ iso, p: f.properties, geometry, bbox: [w, s, e, n] as const, span }];
});

const inBox = ([w, s, e, n]: readonly [number, number, number, number], lng: number, lat: number) =>
  lat >= s && lat <= n && (w <= e ? lng >= w && lng <= e : lng >= w || lng <= e);

const dots: Record<string, number[]> = {};
let total = 0;
for (let lat = -58; lat <= 84; lat += STEP) {
  const columns = Math.max(1, Math.round((360 * Math.cos((lat * Math.PI) / 180)) / STEP));
  for (let i = 0; i < columns; i++) {
    const lng = -180 + (360 * (i + 0.5)) / columns;
    const hit = countries.find((c) => inBox(c.bbox, lng, lat) && geoContains(c.geometry, [lng, lat]));
    if (hit) (dots[hit.iso] ??= []).push(Math.round(lat * 100), Math.round(lng * 100));
  }
}
for (const c of countries) dots[c.iso] ??= [Math.round(Number(c.p.LABEL_Y) * 100), Math.round(Number(c.p.LABEL_X) * 100)];
for (const list of Object.values(dots)) total += list.length / 2;

mkdirSync("public/geo", { recursive: true });
writeFileSync("public/geo/shapes.json", JSON.stringify(countries.map(({ iso, bbox, geometry }) => ({ iso, bbox, geometry }))));
writeFileSync("public/geo/dots.json", JSON.stringify(dots));
writeFileSync(
  "data/countries.json",
  JSON.stringify(
    countries
      .map(({ iso, p, span }) => ({
        iso, en: NAMES[iso]?.[0] ?? p.NAME_EN, de: NAMES[iso]?.[1] ?? p.NAME_DE, region: region(iso, p), lat: p.LABEL_Y, lng: p.LABEL_X,
        span: Math.round(span * 100) / 100,
      }))
      .sort((a, b) => (a.iso < b.iso ? -1 : 1)),
  ).replaceAll("},{", "},\n{"),
);
console.log(`${countries.length} Länder, ${total} Punkte`);
