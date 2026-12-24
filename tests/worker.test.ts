import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { z } from "zod";
import { Feed, News, localTitle, type Article, type Country } from "../lib/types.ts";
import { berlin, briefDue, buildBrief, rank } from "../worker/brief.ts";
import { classify, findMentions, mentionMatcher } from "../worker/classify.ts";
import { discordPayload, postBrief } from "../worker/discord.ts";
import { decode, fetchFeed, pool } from "../worker/fetch.ts";
import { translate } from "../worker/ollama.ts";
import { cleanTitle, cleanUrl, dedupe, parseFeed, pick } from "../worker/parse.ts";

const countries: Country[] = JSON.parse(readFileSync("data/countries.json", "utf8"));
const now = new Date("2026-12-24T09:00:00Z");
const feed: Feed = { country: "DE", source: "Test", url: "https://example.com/feed", lang: "de" };
const article = (over: Partial<Article>): Article => ({
  id: over.title ?? "x", title: "Titel", lang: "en", url: `https://example.com/${encodeURIComponent(over.title ?? "x")}`,
  source: "Test", publishedAt: "2026-12-24T08:00:00.000Z", category: "general", mentions: [], ...over,
});

let base = "";
let reply: (body: string) => [number, string] = () => [200, ""];
const server = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c)).on("end", () => {
    const [status, text] = reply(body);
    res.writeHead(status).end(text);
  });
});
before(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

const rss = (items: string) => `<?xml version="1.0"?><rss version="2.0"><channel>${items}</channel></rss>`;
const item = (title: string, date: string, link = "https://example.com/a?utm_source=rss#top") =>
  `<item><title>${title}</title><link>${link}</link><pubDate>${date}</pubDate></item>`;

test("RSS: nur die letzten 24 Stunden, keine Zukunft, keine Artikel ohne Datum", () => {
  const { total, articles } = parseFeed(
    rss(
      item("Neu &amp;amp; gut", "Thu, 24 Dec 2026 08:00:00 GMT") + item("Alt", "Tue, 22 Dec 2026 08:00:00 GMT") +
        item("Zukunft", "Fri, 25 Dec 2026 08:00:00 GMT") + item("Ohne Datum", ""),
    ),
    feed, now,
  );
  assert.equal(total, 4);
  assert.deepEqual(articles.map((a) => [a.title, a.url]), [["Neu & gut", "https://example.com/a"]]);
});

test("Atom und RSS 1.0 werden gelesen", () => {
  const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title type="html">A</title><link rel="self" href="https://example.com/self"/><link href="https://example.com/atom"/><updated>2026-12-24T07:00:00Z</updated></entry></feed>`;
  const rdf = `<rdf:RDF xmlns:rdf="x"><channel/><item><title>B</title><link>https://example.com/rdf</link><dc:date>2026-12-24T07:00:00Z</dc:date></item></rdf:RDF>`;
  assert.equal(parseFeed(atom, feed, now).articles[0]?.url, "https://example.com/atom");
  assert.equal(parseFeed(rdf, feed, now).articles[0]?.url, "https://example.com/rdf");
});

test("HTML-Seite ist kein Feed", () => assert.throws(() => parseFeed("<html><body>Hi</body></html>", feed, now)));

test("Gefährliche Links und Markup werden verworfen", () => {
  assert.equal(cleanUrl("javascript:alert(1)", "https://example.com"), null);
  assert.equal(cleanUrl("https://user:pw@example.com/", "https://example.com"), null);
  assert.equal(cleanUrl("/a?fbclid=1&id=2", "https://example.com"), "https://example.com/a?id=2");
  assert.equal(cleanTitle("<b>Fett</b> &#39;x&#x27; \u202e 3 < 5"), "Fett 'x' 3 < 5");
});

test("Dedupe nach URL und Titel, neuester bleibt", () => {
  const list = dedupe([
    article({ id: "1", title: "Hallo Welt" }), article({ id: "2", title: "Hallo, Welt!", publishedAt: "2026-12-24T08:30:00.000Z" }),
    article({ id: "3", title: "日本" }), article({ id: "4", title: "中国" }),
  ]);
  assert.deepEqual(list.map((a) => a.id), ["2", "3", "4"]);
});

test("pick mischt Quellen", () => {
  const loud = Array.from({ length: 10 }, (_, i) => article({ id: `l${i}`, title: `laut ${i}`, source: "Laut" }));
  const quiet = article({ id: "q", title: "leise", source: "Leise", publishedAt: "2026-12-23T10:00:00.000Z" });
  assert.ok(pick([...loud, quiet], 3).some((a) => a.id === "q"));
});

test("Kategorien", () => {
  assert.equal(classify("Bundestag stimmt ab"), "politics");
  assert.equal(classify("Inflation rises again"), "economy");
  assert.equal(classify("Bundesliga: Remis"), "sport");
  assert.equal(classify("Award for warm weather"), "general");
});

test("Länder in Schlagzeilen", () => {
  const m = mentionMatcher(countries);
  assert.deepEqual(findMentions(["Germany and France sign deal", "Deutschlands Vertrag"], "DE", m), ["FR"]);
  assert.deepEqual(findMentions(["Tell us more about it"], "DE", m), []);
  assert.deepEqual(findMentions(["US and China talk"], "JP", m).sort(), ["CN", "US"]);
});

test("Zeichensatz aus Header und XML-Kopf", () => {
  assert.equal(decode(Buffer.from([0xfc]), "text/xml; charset=iso-8859-1"), "ü");
  assert.ok(decode(Buffer.from('<?xml version="1.0" encoding="windows-1252"?>\xfc', "latin1"), null).endsWith("ü"));
});

test("Feed-Ausfall wird gemeldet statt geworfen", async () => {
  reply = () => [500, ""];
  assert.equal((await fetchFeed({ ...feed, url: base }, now)).error, "HTTP 500");
  assert.ok((await fetchFeed({ ...feed, url: "http://127.0.0.1:1/" }, now)).error);
});

test("pool hält Reihenfolge und Limit ein", async () => {
  let active = 0, peak = 0;
  const out = await pool([1, 2, 3, 4, 5], 2, async (n) => {
    peak = Math.max(peak, ++active);
    await new Promise((r) => setTimeout(r, 3));
    active--;
    return n * 2;
  });
  assert.deepEqual(out, [2, 4, 6, 8, 10]);
  assert.equal(peak, 2);
});

test("Übersetzung: fehlende Sprache wird ergänzt, Unsinn ignoriert", async () => {
  const list = [article({ title: "Bonjour", lang: "fr" }), article({ title: "Hello", lang: "en" }), article({ title: "Fertig", lang: "de", en: "Done" })];
  let calls = 0;
  reply = () => {
    calls++;
    return [200, JSON.stringify({ message: { content: JSON.stringify({ items: [{ n: 1, en: "Good day", de: "Guten Tag" }, { n: 2, en: "Hello!", de: "Hallo" }, { n: 9, en: "x", de: "x" }] }) } })];
  };
  assert.equal(await translate(list, { url: base, model: "m" }, Date.now() + 5000), 2);
  assert.equal(calls, 1);
  assert.deepEqual([list[0]?.en, list[0]?.de, list[1]?.en, list[1]?.de], ["Good day", "Guten Tag", undefined, "Hallo"]);
  assert.deepEqual(localTitle(list[1]!, "de"), { text: "Hallo", lang: "de", translated: true });
  assert.deepEqual(localTitle(list[1]!, "en"), { text: "Hello", lang: "en", translated: false });
});

test("Übersetzung gibt nach drei Fehlern auf", async () => {
  let calls = 0;
  reply = () => (calls++, [500, "kaputt"]);
  const list = Array.from({ length: 60 }, (_, i) => article({ title: `t${i}`, lang: "fr" }));
  assert.equal(await translate(list, { url: base, model: "m" }, Date.now() + 5000), 0);
  assert.equal(calls, 3);
});

test("Brief ist ab 10 Uhr Berliner Zeit fällig, einmal am Tag, Sommer wie Winter", async () => {
  assert.deepEqual(berlin(now), { date: "2026-12-24", hour: 10 });
  assert.equal(briefDue(null, new Date("2026-12-24T08:59:00Z")), false);
  assert.equal(briefDue(null, now), true);
  assert.equal(briefDue(null, new Date("2026-07-01T08:00:00Z")), true);
  const brief = await buildBrief({ generatedAt: now.toISOString(), countries: {} }, countries, null, now);
  assert.equal(briefDue(brief, now), false);
});

const news: News = {
  generatedAt: now.toISOString(),
  countries: {
    DE: [article({ id: "a", title: "Parliament passes climate budget", source: "A", category: "politics" }), article({ id: "s", title: "Striker wins trophy", source: "A", category: "sport" })],
    FR: [article({ id: "b", title: "German parliament passes climate budget", source: "B", category: "politics", mentions: ["DE"] })],
    US: [article({ id: "c", title: "Senate votes tonight", source: "C", category: "politics" })],
  },
};

test("Rangfolge: mehrere Quellen zählen, gleiche Geschichte nur einmal", () => {
  const eu = rank(news, countries, 8).get("eu") ?? [];
  assert.equal(eu.filter((c) => c.article.title.includes("climate")).length, 1);
  assert.equal(eu[0]?.article.title.includes("climate"), true);
});

test("Brief: Links kommen nie vom Modell, Ausfall fällt auf Schlagzeilen zurück", async () => {
  reply = () => [200, JSON.stringify({ message: { content: JSON.stringify({ items: [{ n: 1, en: "Sum", de: "Kurz" }, { n: 1, en: "dup", de: "dup" }, { n: 99, en: "x", de: "x" }] }) } })];
  const good = await buildBrief(news, countries, { url: base, model: "m" }, now);
  assert.equal(good.summarized, true);
  assert.deepEqual(good.sections[0]?.items.map((i) => i.de), ["Kurz"]);
  assert.ok(good.sections[0]?.items[0]?.url.startsWith("https://example.com/"));
  reply = () => [500, ""];
  const bad = await buildBrief(news, countries, { url: base, model: "m" }, now);
  assert.equal(bad.summarized, false);
  assert.ok((bad.sections[0]?.items.length ?? 0) > 0);
});

test("Discord: keine Pings, Markdown entschärft, Grenzen eingehalten, Webhook geheim", async () => {
  const items = Array.from({ length: 3 }, () => ({ iso: "DE", en: "x", de: `[@everyone](https://evil.test) ${"lang ".repeat(60)}`, url: "https://example.com/a_(b)", source: "Q" }));
  const regions = ["eu", "europe", "americas", "mideast", "asia", "africa", "oceania"] as const;
  const p = discordPayload({ date: "2026-12-24", generatedAt: now.toISOString(), summarized: true, posted: false, sections: regions.map((region) => ({ region, items })) }, countries, "de");
  assert.deepEqual(p.allowed_mentions, { parse: [] });
  assert.ok(p.embeds[0]!.fields.every((f) => f.value.length <= 1024 && !f.value.includes("[@everyone](")));
  assert.ok(JSON.stringify(p.embeds[0]!.fields.map((f) => f.name + f.value).join("")).length <= 6100);
  await assert.rejects(postBrief("https://evil.test/geheim", p), (e: Error) => !e.message.includes("geheim"));
});

test("feeds.json: gültig, keine doppelten URLs, bekannte Länder", () => {
  const feeds = z.array(Feed).parse(JSON.parse(readFileSync("data/feeds.json", "utf8")));
  assert.equal(new Set(feeds.map((f) => f.url)).size, feeds.length);
  const known = new Set(countries.map((c) => c.iso));
  assert.deepEqual(feeds.filter((f) => !known.has(f.country)), []);
});
