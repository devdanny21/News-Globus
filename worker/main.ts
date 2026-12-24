import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { Brief, Feed, News, type Article, type Country } from "../lib/types.ts";
import { briefDue, buildBrief } from "./brief.ts";
import { classify, findMentions, mentionMatcher } from "./classify.ts";
import { discordPayload, postBrief } from "./discord.ts";
import { fetchFeed, pool } from "./fetch.ts";
import { llmFromEnv, translate } from "./ollama.ts";
import { pick } from "./parse.ts";

const PER_COUNTRY = 14;
const TRANSLATE_MS = 15 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

const env = process.env;
const dir = env.DATA_DIR || "public/data";
const now = new Date();
const countries: Country[] = JSON.parse(readFileSync("data/countries.json", "utf8"));
const feeds = z.array(Feed).parse(JSON.parse(readFileSync("data/feeds.json", "utf8")));

function load<T extends z.ZodType>(name: string, schema: T): z.infer<T> | null {
  const path = join(dir, name);
  if (!existsSync(path)) return null;
  const parsed = schema.safeParse(JSON.parse(readFileSync(path, "utf8")));
  if (!parsed.success) console.error(`${name} ist ungültig und wird neu erzeugt`);
  return parsed.success ? parsed.data : null;
}
function save(name: string, value: unknown): void {
  const path = join(dir, name);
  writeFileSync(`${path}.tmp`, JSON.stringify(value));
  renameSync(`${path}.tmp`, path);
}

mkdirSync(dir, { recursive: true });
const oldNews = load("news.json", News);
const oldBrief = load("brief.json", Brief);
const llm = llmFromEnv(env);

// GitHub Actions springt nur ein, wenn der Mac länger nichts geliefert hat.
const freshMinutes = Number(env.SKIP_IF_FRESH_MINUTES || 0);
if (oldNews && now.getTime() - Date.parse(oldNews.generatedAt) < freshMinutes * 60_000) {
  console.log("Daten sind frisch, nichts zu tun.");
  process.exit(0);
}

const results = await pool(feeds, 12, (feed) => fetchFeed(feed, now));
const failed = results.filter((r) => r.error);
for (const { feed, error } of failed) console.error(`${feed.country} ${feed.source}: ${error}`);
if (failed.length === feeds.length) throw new Error("Kein Feed erreichbar, alte Daten bleiben stehen");

const known = new Map(Object.values(oldNews?.countries ?? {}).flat().map((a) => [a.id, a]));
const matcher = mentionMatcher(countries);
const byCountry = new Map<string, Article[]>();
for (const { feed, articles } of results) byCountry.set(feed.country, [...(byCountry.get(feed.country) ?? []), ...articles]);
// Fällt ein Feed kurz aus, bleiben seine Artikel bis zum Ende ihrer 24 Stunden.
for (const { feed } of failed) {
  const kept = (oldNews?.countries[feed.country] ?? []).filter((a) => a.source === feed.source && now.getTime() - Date.parse(a.publishedAt) < DAY);
  byCountry.set(feed.country, [...(byCountry.get(feed.country) ?? []), ...kept]);
}

const news: News = { generatedAt: now.toISOString(), countries: {} };
for (const [iso, articles] of [...byCountry].sort(([a], [b]) => a.localeCompare(b))) {
  const chosen = pick(articles, PER_COUNTRY);
  for (const a of chosen) {
    const old = known.get(a.id);
    if (old?.title === a.title) Object.assign(a, { ...(old.en && { en: old.en }), ...(old.de && { de: old.de }) });
  }
  if (chosen.length > 0) news.countries[iso] = chosen;
}
function enrich(): void {
  for (const [iso, articles] of Object.entries(news.countries))
    for (const a of articles) {
      a.mentions = findMentions([a.title, a.en, a.de], iso, matcher);
      if (a.category === "general") a.category = classify(`${a.en ?? ""} ${a.de ?? ""}`);
    }
}
enrich();

let brief = oldBrief;
if (briefDue(oldBrief, now)) {
  brief = await buildBrief(news, countries, llm, now);
  console.log(`Tagesüberblick ${brief.date}: ${brief.sections.length} Regionen, zusammengefasst: ${brief.summarized}`);
}
if (brief && !brief.posted && env.DISCORD_WEBHOOK_URL && brief.sections.length > 0) {
  try {
    await postBrief(env.DISCORD_WEBHOOK_URL, discordPayload(brief, countries, env.BRIEF_LANG === "en" ? "en" : "de"));
    brief = { ...brief, posted: true };
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
  }
}
if (brief) save("brief.json", brief);

if (llm) {
  // Reihum je Land ein Titel, damit bei knapper Zeit alle Länder etwas abbekommen.
  const lists = Object.values(news.countries);
  const queue = Array.from({ length: PER_COUNTRY }, (_, i) => lists.flatMap((l) => l[i] ?? [])).flat();
  const count = await translate(queue, llm, Date.now() + TRANSLATE_MS);
  console.log(`${count} Titel übersetzt`);
  enrich();
}
save("news.json", news);
const amount = Object.values(news.countries).reduce((n, l) => n + l.length, 0);
console.log(`${amount} Artikel aus ${Object.keys(news.countries).length} Ländern, ${failed.length}/${feeds.length} Feeds ausgefallen`);
