import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { COVERED } from "../lib/covered.ts";
import type { Shape } from "../lib/geo.ts";
import { Brief, Cache, Feed, News, TOPICS, Top, TopicFeed, type Country, type Raw, type Topic } from "../lib/types.ts";
import { fetchAlerts } from "./alerts.ts";
import { briefDue, buildBrief, worldTop } from "./brief.ts";
import { KEYWORD_LANGS } from "./classify.ts";
import { discordPayload, postBrief } from "./discord.ts";
import { fetchAll, fetchRotating } from "./fetch.ts";
import { needsEnglish, toEnglish } from "./firefox.ts";
import { llmFromEnv, translate } from "./ollama.ts";
import { dedupe } from "./parse.ts";
import { select, verdict } from "./select.ts";
import { fetchCves, selectStories } from "./top.ts";

// ROTATE=1: ein kurzer Umlauf pro Minute statt eines Abrufs aller Feeds. Was nicht fertig wird, folgt im nächsten Lauf.
const rotate = process.env.ROTATE === "1";
const TRANSLATE_MS = (rotate ? 0.75 : 11) * 60 * 1000;
const ENGLISH_MS = 7 * 60 * 1000;
const UNCLEAR_PER_COUNTRY = 8;
const DAY = 24 * 60 * 60 * 1000;

const env = process.env;
const dir = env.DATA_DIR || "public/data";
const now = new Date();
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const countries = read("data/countries.json") as Country[];
const shapes = read("public/geo/shapes.json") as Shape[];
const feeds = z.array(Feed).parse(read("data/feeds.json"));
const topicFeeds = z.array(TopicFeed).parse(read("data/topics.json"));

function load<T extends z.ZodType>(name: string, schema: T): z.infer<T> | null {
  const path = join(dir, name);
  if (!existsSync(path)) return null;
  const parsed = schema.safeParse(read(path));
  if (!parsed.success) console.error(`${name} hat ein altes Format und wird neu erzeugt`);
  return parsed.success ? parsed.data : null;
}
function save(name: string, value: unknown): void {
  const path = join(dir, name);
  writeFileSync(`${path}.tmp`, JSON.stringify(value));
  renameSync(`${path}.tmp`, path);
}

mkdirSync(dir, { recursive: true });
const oldNews = load("news.json", News);
const oldTop = load("top.json", Top);
const oldBrief = load("brief.json", Brief);
const cache: Cache = load("cache.json", Cache) ?? { feeds: {}, titles: {} };
const llm = llmFromEnv(env);

// GitHub Actions springt nur ein, wenn der Mac länger nichts geliefert hat.
const freshMinutes = Number(env.SKIP_IF_FRESH_MINUTES || 0);
if (oldNews && now.getTime() - Date.parse(oldNews.generatedAt) < freshMinutes * 60_000) {
  console.log("Daten sind frisch, nichts zu tun.");
  process.exit(0);
}

// Der allererste Lauf holt alles, sonst hätte jedes Land zunächst nur eine Quelle.
const turn = rotate && Object.keys(cache.feeds).length > 0;
const [results, alerts, topicResults, cves] = await Promise.all([turn ? fetchRotating(feeds, (f) => f.country, now, cache) : fetchAll(feeds, now, cache), fetchAlerts(shapes, now), turn ? fetchRotating(topicFeeds, (f) => f.topic, now, cache) : fetchAll(topicFeeds, now, cache), turn && oldTop && now.getMinutes() % 15 ? null : fetchCves()]);
const failed = results.filter((r) => r.error);
const asked = results.filter((r) => r.entry.at === now.toISOString());
if (asked.every((r) => r.error)) throw new Error("Kein Feed erreichbar, alte Daten bleiben stehen");

const byCountry = new Map<string, Raw[]>([...COVERED].map((iso) => [iso, []]));
for (const { feed, entry } of results) byCountry.get(feed.country)?.push(...entry.articles.map((a) => ({ ...a })));
for (const { iso, raw } of alerts) byCountry.get(iso)?.push(raw);
/** Entfernt Doppelte und holt bekannte Übersetzungen zurück. */
function prepare(list: Raw[]): Raw[] {
  const unique = dedupe(list);
  for (const a of unique) {
    const known = cache.titles[a.id];
    if (known?.title === a.title) Object.assign(a, { ...(known.en && { en: known.en }), ...(known.de && { de: known.de }) });
  }
  return unique;
}
for (const [iso, list] of byCountry) byCountry.set(iso, prepare(list));
const byTopic = Object.fromEntries(TOPICS.map((t) => [t, prepare(topicResults.filter((r) => r.feed.topic === t).flatMap((r) => r.entry.articles))])) as Record<Topic, Raw[]>;
const isDown = (iso: string) => results.filter((r) => r.feed.country === iso).every((r) => r.error);
const build = (): News => ({
  generatedAt: now.toISOString(),
  countries: Object.fromEntries([...byCountry].map(([iso, list]) => [iso, { down: isDown(iso), articles: select(list) }])),
});
let news = build();
// Beim allerersten Lauf dauert das Übersetzen Minuten. Bis dahin zeigt die Seite schon die Originaltitel.
if (!oldNews) save("news.json", news);

// Alles, was nicht Deutsch oder Englisch ist, geht zuerst ins Englische: sichtbare Titel und solche, die sich nur übersetzt einordnen lassen.
try {
  const deadline = Date.now() + ENGLISH_MS;
  let done = 0;
  // Übersetztes sortiert sich neu ein, dadurch rücken Titel nach. Nach wenigen Runden ist Ruhe.
  for (const round of [1, 2, 3, 4, 5]) {
    const shown = new Set(Object.values(news.countries).flatMap((c) => c.articles.map((a) => a.id)));
    const wanted = [...byCountry.values()].flat().filter((a) => shown.has(a.id) || (round === 1 && !KEYWORD_LANGS.has(a.lang)));
    done += await toEnglish(wanted.filter(needsEnglish), env.MODEL_DIR || ".cache/models", deadline);
    news = build();
  }
  console.log(`${done} Titel ins Englische übersetzt`);
} catch (error) {
  console.error(`Übersetzung ausgefallen: ${error instanceof Error ? error.message : error}`);
}
const buildTop = (): Top => ({
  generatedAt: now.toISOString(), world: worldTop(news), ai: selectStories(byTopic.ai), cyber: selectStories(byTopic.cyber), cves: cves ?? oldTop?.cves ?? [],
});

// Der Überblick kommt vor der Übersetzung, damit er kurz nach 10 Uhr da ist.
let brief = oldBrief;
if (briefDue(oldBrief, now, llm !== null)) {
  brief = await buildBrief(news, countries, llm, now);
  console.log(`Tagesüberblick ${brief.date}: ${brief.sections.length} Regionen, zusammengefasst: ${brief.summarized}`);
}
if (brief && !brief.posted && env.DISCORD_WEBHOOK_URL && brief.sections.length > 0 && now.getTime() - Date.parse(brief.generatedAt) < DAY / 2) {
  try {
    await postBrief(env.DISCORD_WEBHOOK_URL, discordPayload(brief, countries, env.BRIEF_LANG === "en" ? "en" : "de"));
    brief = { ...brief, posted: true };
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
  }
}
if (brief) save("brief.json", brief);

if (llm) {
  const deadline = Date.now() + TRANSLATE_MS;
  // Runde 1: angezeigte Titel und solche, die sich erst übersetzt einordnen lassen. Runde 2: was dadurch neu angezeigt wird.
  for (const round of [1, 2]) {
    const lists = [...byCountry].map(([iso, list]) => {
      const shown = new Set(news.countries[iso]?.articles.map((a) => a.id));
      const unclear = list.filter((a) => !KEYWORD_LANGS.has(a.lang) && !a.en && verdict(a) === "unclear").slice(0, UNCLEAR_PER_COUNTRY);
      return [...list.filter((a) => shown.has(a.id)), ...(round === 1 ? unclear : [])];
    });
    const top = buildTop();
    for (const t of TOPICS) lists.push(top[t].flatMap((s) => byTopic[t].find((a) => a.id === s.id) ?? []));
    // Reihum je Land ein Titel, damit bei knapper Zeit alle Länder etwas abbekommen.
    const longest = Math.max(...lists.map((l) => l.length));
    const queue = Array.from({ length: longest }, (_, i) => lists.flatMap((l) => l[i] ?? [])).flat();
    console.log(`Runde ${round}: ${await translate(queue, llm, deadline)} Titel übersetzt`);
    news = build();
  }
}
save("news.json", news);
const top = buildTop();
save("top.json", top);

const next: Cache = { feeds: {}, titles: {} };
for (const { feed, entry } of [...results, ...topicResults]) next.feeds[feed.url] = entry;
for (const a of [...byCountry.values(), ...Object.values(byTopic)].flat()) if (a.en || a.de) next.titles[a.id] = { title: a.title, en: a.en, de: a.de };
save("cache.json", next);

const topicFailed = topicResults.filter((r) => r.error);
for (const { feed, error, entry } of topicFailed) console.error(`${feed.topic} ${feed.source}: ${error} (seit ${entry.downSince})`);
for (const { feed, error, entry } of failed) {
  const hours = Math.floor((now.getTime() - Date.parse(entry.downSince ?? now.toISOString())) / 3_600_000);
  console.error(`${hours >= 24 ? `SEIT ${hours} STUNDEN AUSGEFALLEN ` : ""}${feed.country} ${feed.source}: ${error}`);
}
console.log(`${asked.length} Feeds in ${new Set(asked.map((r) => r.feed.country)).size} Ländern abgefragt, ${asked.filter((r) => r.error).length} ohne Antwort`);
const shown = Object.values(news.countries).map((c) => c.articles.length);
console.log(`${shown.reduce((a, b) => a + b, 0)} Artikel, ${shown.filter(Boolean).length}/${COVERED.size} Länder, ${alerts.length} amtliche Warnungen, ${failed.length}/${feeds.length} Feeds ausgefallen`);
console.log(`Weltweit ${top.world.length}, KI ${top.ai.length}, Cyber ${top.cyber.length}, CVE ${top.cves.length}, ${topicFailed.length}/${topicFeeds.length} Themen-Feeds ausgefallen`);
