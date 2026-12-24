import { readLights, readRoads } from "../lib/earth.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { COVERED } from "../lib/covered.ts";
import { createArcs, type Arc } from "../lib/arcs.ts";
import { altitudeFor, countryAt, countryNear, searchCountries, type Shape } from "../lib/geo.ts";
import { adaptRatio } from "../lib/device.ts";
import { subsolarPoint } from "../lib/sun.ts";
import type { City, Country } from "../lib/types.ts";

const shapes: Shape[] = JSON.parse(readFileSync("public/geo/shapes.json", "utf8"));
const countries: Country[] = JSON.parse(readFileSync("data/countries.json", "utf8"));

test("Koordinate zu Land, auch bei Kleinstaaten und an der Datumsgrenze", () => {
  const cases: [string | null, number, number][] = [
    ["DE", 52.52, 13.4], ["FR", 48.86, 2.35], ["NO", 60.5, 9], ["BR", -15.8, -47.9], ["JP", 35.9, 139.5], ["ZA", -26.2, 28], ["US", 39.7, -105],
    ["MT", 35.89, 14.44], ["LU", 49.61, 6.13], ["SG", 1.35, 103.82], ["RU", 66, -172], ["FJ", -17.8, 178], [null, 0, -30],
  ];
  for (const [iso, lat, lng] of cases) assert.equal(countryAt(shapes, lat, lng), iso, `${lat}, ${lng}`);
});

test("Alle 78 Ländercodes haben genau einen Umriss und einen Namen", () => {
  for (const iso of COVERED) {
    assert.equal(shapes.filter((s) => s.iso === iso).length, 1, iso);
    const c = countries.filter((c) => c.iso === iso);
    assert.equal(c.length, 1, iso);
    assert.ok(c[0]!.de && c[0]!.en, iso);
  }
});

test("Suche auf Deutsch, Englisch, mit Code und ohne Umlaute", () => {
  const first = (q: string) => searchCountries(countries, q)[0]?.iso;
  assert.deepEqual(["malta", "Osterr", "Germany", "us", "Luxem", "singap"].map(first), ["MT", "AT", "DE", "US", "LU", "SG"]);
  assert.deepEqual(searchCountries(countries, "  "), []);
});

test("Kleine Länder werden näher herangeholt", () => assert.ok(altitudeFor(0.4) < altitudeFor(9) && altitudeFor(200) <= 2.2));

test("Kleinstaaten lassen sich auch knapp daneben treffen", () => {
  assert.equal(countryNear(shapes, countries, 35.6, 14.9, 1), "MT");
  assert.equal(countryNear(shapes, countries, 1.6, 104.2, 1), "SG");
  assert.equal(countryNear(shapes, countries, 48.86, 2.35, 1), "FR");
});

test("Bogenketten: nächster Start ist letzte Landung, Obergrenze hält", () => {
  const cities: City[] = JSON.parse(readFileSync("data/cities.json", "utf8"));
  for (const max of [24, 10]) {
    const step = createArcs(cities, max);
    const seen = new Map<number, Arc>();
    let starts = 0;
    for (let i = 0; i < 200; i++) {
      const { arcs, rings } = step();
      assert.ok(arcs.length <= max);
      for (const a of arcs) {
        if (!seen.has(a.id) && ![...seen.values()].some((b) => b.to === a.from && b.born + b.ticks === a.born)) starts++;
        seen.set(a.id, a);
      }
      for (const r of rings) assert.equal(seen.get(r.id)?.to, r.city);
    }
    // Nur der jeweils erste Bogen jeder Kette hat keinen Vorgänger.
    assert.equal(starts, max / 2);
  }
});

test("Leichte Grenzen: alle Länder da, viel kleiner, gleiche Treffer", () => {
  const lite: Shape[] = JSON.parse(readFileSync("public/geo/shapes-lite.json", "utf8"));
  const points = (list: Shape[]) => list.flatMap((s) => s.geometry.coordinates.flat(2)).length;
  assert.equal(lite.length, shapes.length);
  assert.ok(lite.every((s) => s.geometry.coordinates.length > 0));
  assert.ok(points(lite) < points(shapes) * 0.35, `${points(lite)} von ${points(shapes)}`);
  for (const [iso, lat, lng] of [["DE", 52.52, 13.4], ["FR", 48.86, 2.35], ["MT", 35.89, 14.44], ["SG", 1.35, 103.82], ["RU", 66, -172], ["US", 39.7, -105]] as const)
    assert.equal(countryAt(lite, lat, lng), iso);
});

test("Sonnenstand", () => {
  const winter = subsolarPoint(new Date("2026-12-21T12:00:00Z"));
  assert.ok(Math.abs(winter.lat + 23.4) < 0.5 && Math.abs(winter.lng) < 2, JSON.stringify(winter));
  const spring = subsolarPoint(new Date("2026-03-20T18:00:00Z"));
  assert.ok(Math.abs(spring.lat) < 0.7 && Math.abs(spring.lng + 88) < 2, JSON.stringify(spring));
});

test("Auflösung sinkt nur bei schwacher Bildrate und nie unter 1", () => {
  assert.equal(adaptRatio(1.5, 58), 1.5);
  assert.equal(adaptRatio(1.5, 38), 1.25);
  assert.equal(adaptRatio(1.5, 15), 1);
  assert.equal(adaptRatio(1, 10), 1);
});

test("Klick auf Italien trifft Italien, Kleinstaaten bleiben erreichbar", () => {
  const list: Country[] = JSON.parse(readFileSync("data/countries.json", "utf8"));
  assert.equal(countryNear(shapes, list, 42.4, 12.9, 1.6), "IT");
  assert.equal(countryNear(shapes, list, 49.75, 6.1, 1.6), "LU");
  assert.equal(countryNear(shapes, list, 35.6, 14.9, 1.6), "MT");
});

test("Straßen und Lichter liegen auf der Karte, Berlin leuchtet", () => {
  const file = (name: string) => { const b = readFileSync(`public/earth/${name}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
  const flat = (lat: number, lng: number) => { assert.ok(Math.abs(lat) <= 90 && Math.abs(lng) <= 181, `${lat},${lng}`); return { x: lng, y: lat, z: 0 }; };
  const all = readRoads(file("roads.bin"), Infinity, flat);
  const main = readRoads(file("roads.bin"), 251_130, flat);
  assert.ok(main.length > 100_000 && all.length > main.length);
  const { position, glow } = readLights(file("lights.bin"), 100, flat);
  assert.equal(glow.length, 100);
  const every = readLights(file("lights.bin"), Infinity, flat).position;
  assert.ok(position.length === 300 && every.some((lng, i) => i % 3 === 0 && Math.hypot(lng - 13.4, every[i + 1]! - 52.5) < 0.2));
});
