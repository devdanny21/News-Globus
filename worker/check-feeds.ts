// Prüft jeden Feed mit einem echten Abruf und schreibt COVERAGE.md.
import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { Feed, type Country } from "../lib/types.ts";
import { fetchFeed, pool } from "./fetch.ts";

const LARGE = new Set("DE FR IT ES PL NL GB US BR IN CN JP".split(" "));
const countries: Country[] = JSON.parse(readFileSync("data/countries.json", "utf8"));
const feeds = z.array(Feed).parse(JSON.parse(readFileSync("data/feeds.json", "utf8")));
const now = new Date();
const results = await pool(feeds, 12, (feed) => fetchFeed(feed, now));

for (const r of results)
  console.log(`FEED\t${r.error ? "FAIL" : r.articles.length ? "OK" : "STALE"}\t${r.feed.country}\t${r.feed.source}\t${r.total}\t${r.articles.length}\t${r.feed.url}\t${r.error ?? (r.articles.length ? "" : `erstes Datum: „${r.sampleDate ?? "kein Eintrag"}“`)}`);

const rows = [...new Set(feeds.map((f) => f.country))].sort().map((iso) => {
  const own = results.filter((r) => r.feed.country === iso);
  const good = own.filter((r) => r.articles.length > 0);
  const minimum = LARGE.has(iso) ? 4 : 2;
  const names = own.map((r) => `${r.feed.source}${r.feed.state ? " (Staatsmedium)" : ""}${r.articles.length ? "" : " ✗"}`).join(", ");
  return `| ${iso} | ${countries.find((c) => c.iso === iso)?.de} | ${good.length} | ${good.length >= minimum ? "ja" : `nein (Ziel ${minimum})`} | ${names} |`;
});
const working = results.filter((r) => r.articles.length > 0).length;
writeFileSync(
  "COVERAGE.md",
  `# Abdeckung\n\nErzeugt von \`npm run check:feeds\` am ${now.toISOString().slice(0, 16)} UTC. ` +
    `${working} von ${feeds.length} Feeds lieferten Artikel der letzten 24 Stunden. ✗ heißt: beim Test kein aktueller Artikel.\n\n` +
    `| Code | Land | Aktive Feeds | Ziel erreicht | Quellen |\n| --- | --- | --- | --- | --- |\n${rows.join("\n")}\n`,
);
console.log(`${working}/${feeds.length} Feeds aktiv`);
