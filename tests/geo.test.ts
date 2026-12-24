import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { COVERED } from "../lib/covered.ts";
import { createArcs, type Arc } from "../lib/arcs.ts";
import { altitudeFor, countryAt, countryNear, searchCountries, type Shape } from "../lib/geo.ts";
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
