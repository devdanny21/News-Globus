// Erzeugt die Geodaten aus Natural Earth 1:50m (public domain).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { geoArea, geoBounds, type GeoPermissibleObjects } from "d3-geo";
import { feature } from "topojson-client";
import { topology } from "topojson-server";
import { presimplify, quantile, simplify } from "topojson-simplify";
import type { GeometryCollection, Feature, MultiPolygon, Polygon, Position } from "geojson";

const SOURCE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_admin_0_countries.geojson";
const EU = new Set("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE".split(" "));

// Natural Earth führt hier Langformen, die in Schlagzeilen kaum vorkommen.
const NAMES: Record<string, [en: string, de: string]> = {
  CN: ["China", "China"], TW: ["Taiwan", "Taiwan"], US: ["United States", "USA"], GB: ["United Kingdom", "Großbritannien"],
};

type Props = Record<string, string | number>;
type Shape = Feature<Polygon | MultiPolygon, Props>;

function region(iso: string, p: Props): string {
  if (EU.has(iso)) return "eu";
  if (p.CONTINENT === "Europe" || iso === "TR") return "europe";
  if (p.SUBREGION === "Western Asia" || iso === "IR") return "mideast";
  if (p.CONTINENT === "North America") return "northamerica";
  if (p.CONTINENT === "South America") return "southamerica";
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

mkdirSync("public/geo", { recursive: true });
writeFileSync("public/geo/shapes.json", JSON.stringify(countries.map(({ iso, bbox, geometry }) => ({ iso, bbox, geometry }))));

// Leichte Fassung für Handys. TopoJSON vereinfacht gemeinsame Grenzen gemeinsam, so entstehen keine Lücken.
// Kleine Länder behalten jedes Detail, winzige Inseln großer Länder fallen weg.
const collection: GeometryCollection = { type: "GeometryCollection", geometries: countries.map((c) => c.geometry) };
const topo = presimplify(topology({ all: collection }) as unknown as Parameters<typeof presimplify>[0]);
const light = simplify(topo, quantile(topo, 0.2));
const geometries = (light.objects.all as unknown as { geometries: Parameters<typeof feature>[1][] }).geometries;
const size = (ring: Position[]) => Math.max(...[0, 1].map((k) => Math.max(...ring.map((p) => p[k]!)) - Math.min(...ring.map((p) => p[k]!))));
const lite = countries.map(({ iso, bbox, geometry, span }, i) => {
  if (span < 3) return { iso, bbox, geometry };
  const simple = (feature(light, geometries[i]!) as unknown as Feature<MultiPolygon>).geometry.coordinates;
  const largest = Math.max(...simple.map((p) => size(p[0]!)));
  const coordinates = simple.filter((p) => p[0]!.length > 3 && (size(p[0]!) > 0.5 || size(p[0]!) === largest)).map((p) => p.filter((ring) => ring.length > 3));
  return { iso, bbox, geometry: { type: "MultiPolygon", coordinates } };
});
writeFileSync("public/geo/shapes-lite.json", JSON.stringify(lite));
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
console.log(`${countries.length} Länder`);
