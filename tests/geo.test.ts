import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { altitudeFor, countryAt, searchCountries, type Shape } from "../lib/geo.ts";
import type { Country } from "../lib/types.ts";

const shapes: Shape[] = JSON.parse(readFileSync("public/geo/shapes.json", "utf8"));
const dots: Record<string, number[]> = JSON.parse(readFileSync("public/geo/dots.json", "utf8"));
const countries: Country[] = JSON.parse(readFileSync("data/countries.json", "utf8"));

test("Koordinate zu Land, auch bei Kleinstaaten und an der Datumsgrenze", () => {
  const cases: [string | null, number, number][] = [
    ["DE", 52.52, 13.4], ["FR", 48.86, 2.35], ["NO", 60.5, 9], ["BR", -15.8, -47.9], ["JP", 35.9, 139.5], ["ZA", -26.2, 28], ["US", 39.7, -105],
    ["MT", 35.89, 14.44], ["LU", 49.61, 6.13], ["SG", 1.35, 103.82], ["RU", 66, -172], ["FJ", -17.8, 178], [null, 0, -30],
  ];
  for (const [iso, lat, lng] of cases) assert.equal(countryAt(shapes, lat, lng), iso, `${lat}, ${lng}`);
});

test("Jedes Feed-Land hat Umriss, Punkte und Namen", () => {
  const feeds: { country: string }[] = JSON.parse(readFileSync("data/feeds.json", "utf8"));
  for (const { country } of feeds) {
    assert.ok(shapes.some((s) => s.iso === country) && (dots[country]?.length ?? 0) >= 2, country);
    assert.ok(countries.some((c) => c.iso === country && c.de && c.en), country);
  }
});

test("Suche auf Deutsch, Englisch, mit Code und ohne Umlaute", () => {
  const first = (q: string) => searchCountries(countries, q)[0]?.iso;
  assert.deepEqual(["malta", "Osterr", "Germany", "us", "Luxem", "singap"].map(first), ["MT", "AT", "DE", "US", "LU", "SG"]);
  assert.deepEqual(searchCountries(countries, "  "), []);
});

test("Kleine Länder werden näher herangeholt", () => assert.ok(altitudeFor(0.4) < altitudeFor(9) && altitudeFor(200) <= 2.2));
