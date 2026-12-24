// Prüft jeden Feed mit einem echten Abruf und schreibt COVERAGE.md.
import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { COVERED, LARGE } from "../lib/covered.ts";
import { categoryNames } from "../lib/i18n.ts";
import { CATEGORIES, Feed, TopicFeed, type Country } from "../lib/types.ts";
import { fetchAll } from "./fetch.ts";
import { verdict } from "./select.ts";

const countries: Country[] = JSON.parse(readFileSync("data/countries.json", "utf8"));
const feeds = z.array(Feed).parse(JSON.parse(readFileSync("data/feeds.json", "utf8")));
const now = new Date();
const topicFeeds = z.array(TopicFeed).parse(JSON.parse(readFileSync("data/topics.json", "utf8")));
const [results, topicResults] = await Promise.all([fetchAll(feeds, now), fetchAll(topicFeeds, now)]);

for (const { feed, entry, total, error, sampleDate } of [...results, ...topicResults]) {
  const count = entry.articles.length;
  const note = error ?? (count ? "" : `erstes Datum: „${sampleDate ?? "kein Eintrag"}“`);
  console.log(["FEED", error ? "FAIL" : count ? "OK" : "STALE", "country" in feed ? feed.country : feed.topic, feed.source, total, count, feed.url, note].join("\t"));
}

let reached = 0;
const rows = [...COVERED].sort().map((iso) => {
  const own = results.filter((r) => r.feed.country === iso);
  const good = own.filter((r) => r.entry.articles.length > 0).length;
  const goal = LARGE.has(iso) ? 4 : 2;
  if (good >= goal) reached++;
  const verdicts = own.flatMap((r) => r.entry.articles).map(verdict);
  const counts = CATEGORIES.map((c) => verdicts.filter((v) => v === c).length);
  const gaps = own.filter((r) => r.entry.articles.length === 0).map((r) => `${r.feed.source} (${r.error ?? "nichts aus 24 h"})`);
  const note = [good < goal && `**Ziel ${goal} verfehlt**`, ...gaps].filter(Boolean).join(", ");
  return `| ${iso} | ${countries.find((c) => c.iso === iso)?.de} | ${good}/${own.length} | ${counts.join(" | ")} | ${note.replaceAll("|", "/") || "keine"} |`;
});
const working = results.filter((r) => r.entry.articles.length > 0).length;
writeFileSync(
  "COVERAGE.md",
  `# Abdeckung

Erzeugt von \`npm run check:feeds\` am ${now.toISOString().slice(0, 16).replace("T", " ")} UTC.
${working} von ${feeds.length} Feeds lieferten Artikel der letzten 24 Stunden. ${reached} von ${COVERED.size} Ländern erreichen das Ziel (2 Feeds, 4 für große Länder).

Die Themenspalten zählen Meldungen vor der Übersetzung. In Sprachen außer DE, EN, FR, ES, PT und IT zählt dort nur die Feed-Kategorie, nach der Übersetzung kommen weitere dazu. „HTTP 403“ heißt meist, dass die Seite Rechenzentren sperrt; vom Mac aus kann der Feed gehen.

| Code | Land | Aktive Feeds | ${CATEGORIES.map((c) => categoryNames.de[c]).join(" | ")} | Bekannte Lücken |
| --- | --- | --- | ${CATEGORIES.map(() => "---").join(" | ")} | --- |
${rows.join("\n")}

## KI & Cyber

| Thema | Quelle | Meldungen aus 24 h | Lücke |
| --- | --- | --- | --- |
${topicResults.map((r) => `| ${r.feed.topic === "ai" ? "KI" : "Cyber"} | ${r.feed.source} | ${r.entry.articles.length} | ${(r.error ?? "keine").replaceAll("|", "/")} |`).join("\n")}
`,
);
console.log(`${working}/${feeds.length} Feeds aktiv, ${reached}/${COVERED.size} Länder am Ziel`);
